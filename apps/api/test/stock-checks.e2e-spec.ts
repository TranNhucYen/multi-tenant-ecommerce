import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { InventoryModule } from '../src/inventory/inventory.module';
import { OrdersModule } from '../src/orders/orders.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'stock-checks-test-access-key';

describeWithDatabase('Stock checks (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let permissionIds: bigint[];

  beforeAll(async () => {
    database = await openTestDatabase();
    const permissions = await database.prisma.permission.createManyAndReturn({
      data: [{ code: 'stock_check:manage' }, { code: 'order:create' }],
    });
    permissionIds = permissions.map(({ id }) => id);
    const module = await Test.createTestingModule({
      imports: [
        InventoryModule,
        OrdersModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: secret,
              JWT_REFRESH_SECRET: 'stock-check-refresh-key',
            }),
          ],
        }),
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(database.prisma)
      .compile();
    app = module.createNestApplication<INestApplication<Server>>();
    app.useGlobalPipes(new ZodValidationPipe());
    await app.init();
  }, 20_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await database?.close();
    }
  }, 20_000);

  function api() {
    return request(app.getHttpServer());
  }

  async function fixture(authorized = true) {
    const { prisma } = database;
    const { storeId, actorId, shoppers } = await seedCheckout(prisma);
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: actorId, storeId } },
    });
    if (authorized) {
      await prisma.rolePermission.createMany({
        data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
      });
    }
    const primary = shoppers[0];
    await prisma.inventoryLevel.update({
      where: { variantId: primary.variantId },
      data: { quantity: 100 },
    });
    const token = new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
    return {
      storeId,
      actorId,
      primary,
      second: shoppers[1],
      auth: { Authorization: `Bearer ${token}` },
      route: `/stores/${storeId}/stock-checks`,
    };
  }

  type Fixture = Awaited<ReturnType<typeof fixture>>;

  async function createCheck(shop: Fixture, code: string) {
    const response = await api()
      .post(shop.route)
      .set(shop.auth)
      .send({ code })
      .expect(201);
    expect(response.body).toMatchObject({ status: 'draft', items: [] });
    return `${shop.route}/${response.body.id}`;
  }

  async function start(shop: Fixture, item: string, restartFrom?: string) {
    const response = await api()
      .put(`${item}/start`)
      .set(shop.auth)
      .send({ restartFrom })
      .expect(200);
    return response.body as { startedAt: string; systemQuantity: number };
  }

  function record(
    shop: Fixture,
    item: string,
    startedAt: string,
    countedQuantity: number,
  ) {
    return api()
      .put(`${item}/count`)
      .set(shop.auth)
      .send({ startedAt, countedQuantity });
  }

  function sell(shop: Fixture, quantity: number) {
    return api()
      .post(`/stores/${shop.storeId}/orders/manual`)
      .set(shop.auth)
      .send({
        requestId: randomUUID(),
        customerId: shop.primary.customerId.toString(),
        items: [
          { variantUnitId: shop.primary.variantUnitId.toString(), quantity },
        ],
      })
      .expect(201);
  }

  it('generates distinct codes for concurrent drafts and skips a manually assigned code', async () => {
    const { prisma } = database;
    const shop = await fixture();
    const { body: manual } = await api()
      .post(shop.route)
      .set(shop.auth)
      .send({ code: ' KK-LEGACY ' })
      .expect(201);
    expect(manual.code).toBe('KK-LEGACY');
    const reserved = `KK-${(BigInt(manual.id) + 1n).toString().padStart(6, '0')}`;
    await prisma.stockCheck.update({
      where: { id: BigInt(manual.id) },
      data: { code: reserved },
    });

    const { body: preview } = await api()
      .post(`${shop.route}/reserve-code`)
      .set(shop.auth)
      .expect(201);
    const drafts = await Promise.all(
      [
        {},
        { code: '  ', note: 'Count the front shelf' },
        { codeReservation: preview.reservation },
      ].map((data) =>
        api().post(shop.route).set(shop.auth).send(data).expect(201),
      ),
    );
    const codes = drafts.map(({ body }) => body.code);
    expect(new Set(codes).size).toBe(drafts.length);
    expect(codes).not.toContain(reserved);
    expect(codes[2]).toBe(preview.code);
    expect(drafts[1]?.body.note).toBe('Count the front shelf');
    for (const { body } of drafts) {
      expect(body).toMatchObject({
        code: `KK-${String(body.id).padStart(6, '0')}`,
        status: 'draft',
        items: [],
      });
    }
    await expect(
      prisma.stockCheck.count({ where: { storeId: shop.storeId } }),
    ).resolves.toBe(4);
  });

  it('applies the difference to current stock after a sale and completes only once', async () => {
    const { prisma } = database;
    const shop = await fixture();
    const check = await createCheck(shop, 'CHECK-100');
    const item = `${check}/items/${shop.primary.variantId}`;
    const unchanged = `${check}/items/${shop.second.variantId}`;
    const first = await start(shop, item);
    const second = await start(shop, unchanged);
    expect(first.systemQuantity).toBe(100);
    expect(await start(shop, item)).toMatchObject(first);

    await record(shop, item, first.startedAt, 98)
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          systemQuantity: 100,
          countedQuantity: 98,
          difference: -2,
        });
      });
    await record(shop, item, first.startedAt, 98).expect(200);
    await api().post(`${check}/complete`).set(shop.auth).expect(409);
    await record(shop, unchanged, second.startedAt, 10).expect(200);
    await sell(shop, 3);

    const outcomes = await Promise.all([
      api().post(`${check}/complete`).set(shop.auth).expect(201),
      api().post(`${check}/complete`).set(shop.auth).expect(201),
    ]);
    expect(outcomes[0].body).toMatchObject({
      status: 'completed',
      completedAt: expect.any(String),
    });
    expect(outcomes[1].body).toEqual(outcomes[0].body);
    const adjustments = await prisma.stockMovement.findMany({
      where: { storeId: shop.storeId, type: 'adjustment' },
    });
    expect(adjustments).toEqual([
      expect.objectContaining({
        variantId: shop.primary.variantId,
        quantityChange: -2,
        quantityAfter: 95,
        referenceType: 'stock_check',
        referenceId: BigInt(outcomes[0].body.id),
        createdBy: shop.actorId,
      }),
    ]);
    expect(
      await prisma.inventoryLevel.findUnique({
        where: { variantId: shop.primary.variantId },
      }),
    ).toMatchObject({ quantity: 95 });
    await api()
      .get(shop.route)
      .set(shop.auth)
      .query({ status: 'completed' })
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toEqual([
          expect.objectContaining({ status: 'completed', code: 'CHECK-100' }),
        ]);
      });
  });

  it('requires a fresh count when sales occur during counting and rejects a stale submission', async () => {
    const shop = await fixture();
    const check = await createCheck(shop, 'RECOUNT-MID-SALE');
    const item = `${check}/items/${shop.primary.variantId}`;
    const first = await start(shop, item);
    await sell(shop, 3);
    await record(shop, item, first.startedAt, 98)
      .expect(409)
      .expect(({ body }) => {
        expect(body.message).toContain('Recount this variant');
      });
    const second = await start(shop, item, first.startedAt);
    expect(second.systemQuantity).toBe(97);
    await record(shop, item, first.startedAt, 95).expect(409);
    await record(shop, item, second.startedAt, 95).expect(200);
    await api().post(`${check}/complete`).set(shop.auth).expect(201);
  });

  it('requires a recount after another check adjusts the same stock', async () => {
    const { prisma } = database;
    const shop = await fixture();
    const first = await createCheck(shop, 'ADJUST-ONE');
    const second = await createCheck(shop, 'ADJUST-TWO');
    const firstItem = `${first}/items/${shop.primary.variantId}`;
    const secondItem = `${second}/items/${shop.primary.variantId}`;
    await record(
      shop,
      firstItem,
      (await start(shop, firstItem)).startedAt,
      98,
    ).expect(200);
    await record(
      shop,
      secondItem,
      (await start(shop, secondItem)).startedAt,
      98,
    ).expect(200);
    await api().post(`${first}/complete`).set(shop.auth).expect(201);
    await api().post(`${second}/complete`).set(shop.auth).expect(409);
    await api()
      .get(second)
      .set(shop.auth)
      .expect(200)
      .expect(({ body }) => {
        expect(body.status).toBe('draft');
      });
    expect(
      await prisma.inventoryLevel.findUnique({
        where: { variantId: shop.primary.variantId },
      }),
    ).toMatchObject({ quantity: 98 });
  });

  it('enforces staff permissions, store ownership, and suspension on mutations', async () => {
    const shop = await fixture();
    const other = await fixture(false);
    await api()
      .post(other.route)
      .set(other.auth)
      .send({ code: 'NO-PERMISSION' })
      .expect(403);
    const check = await createCheck(shop, 'STORED-CHECK');
    await api()
      .put(`${check}/items/${other.primary.variantId}/start`)
      .set(shop.auth)
      .send({})
      .expect(404);
    await api()
      .post(shop.route)
      .set(shop.auth)
      .send({ code: 'STORED-CHECK' })
      .expect(409);
    await api()
      .post(`${check}/cancel`)
      .set(shop.auth)
      .expect(201)
      .expect(({ body }) => {
        expect(body.status).toBe('cancelled');
      });
    await api().post(`${check}/complete`).set(shop.auth).expect(409);
    await database.prisma.store.update({
      where: { id: shop.storeId },
      data: { status: 'suspended' },
    });
    await api().get(check).set(shop.auth).expect(200);
    await api()
      .post(shop.route)
      .set(shop.auth)
      .send({ code: 'BLOCKED' })
      .expect(403);
  });
});
