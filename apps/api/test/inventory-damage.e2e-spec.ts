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
import { PrismaService } from '../src/prisma/prisma.service';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'inventory-damage-test-access-key';

describeWithDatabase('Damaged and low stock (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let permissions: { id: bigint; code: string }[];

  beforeAll(async () => {
    database = await openTestDatabase();
    permissions = await database.prisma.permission.createManyAndReturn({
      data: [{ code: 'inventory:view' }, { code: 'inventory:adjust' }],
      select: { id: true, code: true },
    });
    const module = await Test.createTestingModule({
      imports: [
        InventoryModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [() => ({ JWT_ACCESS_SECRET: secret })],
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

  async function shop(canAdjust = true) {
    const { prisma } = database;
    const { storeId, actorId, shoppers, productId } =
      await seedCheckout(prisma);
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: actorId, storeId } },
    });
    await prisma.rolePermission.createMany({
      data: permissions
        .filter(({ code }) => canAdjust || code === 'inventory:view')
        .map(({ id }) => ({ roleId, permissionId: id })),
    });
    const token = new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
    return {
      storeId,
      actorId,
      productId,
      variantId: shoppers[0].variantId,
      otherVariant: shoppers[1].variantId,
      auth: { Authorization: `Bearer ${token}` },
      route: `/stores/${storeId}/inventory`,
    };
  }

  function writeOff(quantity: number) {
    return {
      requestId: randomUUID(),
      quantity,
      reason: 'Damaged packaging',
      fromSellableStock: true,
    };
  }

  it('deducts sellable stock once on concurrent replay and records the reason', async () => {
    const { prisma } = database;
    const store = await shop();
    const variantRoute = `${store.route}/${store.variantId}`;
    const damage = `${variantRoute}/damaged-stock`;
    const data = writeOff(5);
    const [first, retry] = await Promise.all([
      api().post(damage).set(store.auth).send(data).expect(201),
      api().post(damage).set(store.auth).send(data).expect(201),
    ]);
    expect(retry.body).toEqual(first.body);
    expect(first.body.movement).toMatchObject({
      type: 'damaged',
      quantityChange: -5,
      quantityAfter: 5,
      note: data.reason,
      createdBy: store.actorId.toString(),
      referenceType: null,
      referenceId: null,
    });
    await api()
      .post(damage)
      .set(store.auth)
      .send({ ...data, quantity: 4 })
      .expect(409);
    await api().post(damage).set(store.auth).send(writeOff(6)).expect(409);
    await api()
      .get(`${variantRoute}/movements`)
      .set(store.auth)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toEqual([first.body.movement]);
      });
    await api()
      .get(variantRoute)
      .set(store.auth)
      .expect(200)
      .expect(({ body }) => {
        expect(body.quantity).toBe(5);
      });
    await api()
      .get(`${store.route}/low-stock`)
      .set(store.auth)
      .expect(200)
      .expect(({ body }) => {
        expect(body.items).toEqual([
          expect.objectContaining({
            variantId: store.variantId.toString(),
            quantity: 5,
          }),
        ]);
      });
    expect(
      await prisma.stockMovement.count({ where: { storeId: store.storeId } }),
    ).toBe(1);
  });

  it('requires a reason and sellable stock confirmation, and enforces store permissions', async () => {
    const store = await shop();
    const readOnly = await shop(false);
    const damage = `${store.route}/${store.variantId}/damaged-stock`;

    await api()
      .post(damage)
      .set(store.auth)
      .send({ ...writeOff(1), fromSellableStock: false })
      .expect(400);
    await api()
      .post(damage)
      .set(store.auth)
      .send({ ...writeOff(1), reason: ' ' })
      .expect(400);
    await api().post(damage).set(store.auth).send(writeOff(0)).expect(400);
    await api()
      .post(`${readOnly.route}/${readOnly.variantId}/damaged-stock`)
      .set(readOnly.auth)
      .send(writeOff(1))
      .expect(403);
    await api()
      .post(`${store.route}/${readOnly.variantId}/damaged-stock`)
      .set(store.auth)
      .send(writeOff(1))
      .expect(404);
    await database.prisma.store.update({
      where: { id: store.storeId },
      data: { status: 'suspended' },
    });
    await api().post(damage).set(store.auth).send(writeOff(1)).expect(403);
    await api().get(`${store.route}/low-stock`).set(store.auth).expect(200);
    expect(
      await database.prisma.stockMovement.count({
        where: { storeId: store.storeId },
      }),
    ).toBe(0);
  });

  it('lists only this store’s variants at or below its current threshold without writing movements', async () => {
    const { prisma } = database;
    const store = await shop(false);
    const other = await shop();
    await prisma.storeSetting.update({
      where: { storeId: store.storeId },
      data: { lowStockThreshold: 7 },
    });
    await prisma.inventoryLevel.update({
      where: { variantId: store.variantId },
      data: { quantity: 7 },
    });
    await prisma.inventoryLevel.update({
      where: { variantId: other.variantId },
      data: { quantity: 0 },
    });

    const variants = await prisma.productVariant.createManyAndReturn({
      data: Array.from({ length: 50 }, (_, index) => ({
        storeId: store.storeId,
        productId: store.productId,
        sku: `LOW-${index}`,
        name: `Low ${index}`,
      })),
      select: { id: true },
    });
    await prisma.inventoryLevel.createMany({
      data: variants.map(({ id }) => ({
        variantId: id,
        storeId: store.storeId,
        quantity: 0,
      })),
    });
    const lowStock = `${store.route}/low-stock`;
    const first = await api().get(lowStock).set(store.auth).expect(200);
    expect(first.body.lowStockThreshold).toBe(7);
    expect(first.body.items).toHaveLength(50);
    expect(
      first.body.items.map(({ variantId }: { variantId: string }) => variantId),
    ).toEqual(
      variants
        .map(({ id }) => id)
        .sort((a, b) => (a > b ? -1 : 1))
        .map(String),
    );
    const second = await api()
      .get(lowStock)
      .set(store.auth)
      .query({ beforeVariantId: first.body.nextBeforeVariantId })
      .expect(200);
    expect(second.body.items).toEqual([
      expect.objectContaining({
        variantId: store.variantId.toString(),
        productId: store.productId.toString(),
        quantity: 7,
      }),
    ]);
    expect(second.body.nextBeforeVariantId).toBeNull();
    await api()
      .get(lowStock)
      .set(store.auth)
      .query({ beforeVariantId: '0' })
      .expect(400);
    expect(
      await prisma.stockMovement.count({ where: { storeId: store.storeId } }),
    ).toBe(0);
  });
});
