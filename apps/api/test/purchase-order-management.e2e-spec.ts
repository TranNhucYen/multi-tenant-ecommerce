import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { PurchaseOrdersModule } from '../src/purchase-orders/purchase-orders.module';
import { SuppliersModule } from '../src/suppliers/suppliers.module';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'purchase-management-test-key';

describeWithDatabase('Purchase order management (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let permissionIds: bigint[];

  beforeAll(async () => {
    database = await openTestDatabase();
    const permissions = await database.prisma.permission.createManyAndReturn({
      data: [
        'purchase:create',
        'purchase:receive',
        'purchase:view',
        'supplier:manage',
      ].map((code) => ({ code })),
      select: { id: true },
    });
    permissionIds = permissions.map(({ id }) => id);
    const module = await Test.createTestingModule({
      imports: [
        PurchaseOrdersModule,
        SuppliersModule,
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

  async function fixture() {
    const { prisma } = database;
    const {
      storeId,
      actorId,
      shoppers: [item],
    } = await seedCheckout(prisma);
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: actorId, storeId } },
    });
    await prisma.rolePermission.createMany({
      data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
    });
    const supplier = await prisma.supplier.create({
      data: {
        storeId,
        name: 'Supplier',
        note: 'Original note',
        phone: '0999999999',
      },
    });
    const token = new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
    const api = () => request(app.getHttpServer());
    const post = (path: string) =>
      api().post(`/stores/${storeId}/${path}`).auth(token, { type: 'bearer' });
    const createOrder = (overrides?: { note: string }) =>
      post('purchase-orders').send({
        supplierId: supplier.id.toString(),
        note: 'Original order note',
        items: [
          {
            variantId: item.variantId.toString(),
            variantUnitId: item.variantUnitId.toString(),
            quantity: 4,
            unitCost: '25',
          },
        ],
        ...overrides,
      });
    return { api, storeId, token, supplier, item, post, createOrder };
  }

  it('cancels an order before its first receipt without changing inventory', async () => {
    const f = await fixture();
    await f
      .createOrder({ note: '[Dừng nhận phần còn lại]\nGhi chú nhập tay' })
      .expect(400);
    const { body: draft } = await f.createOrder().expect(201);
    const path = `purchase-orders/${draft.id}`;
    await f.post(path + '/order').expect(201);
    await f
      .post(path + '/stop-receiving')
      .send({ reason: 'Too early' })
      .expect(409);
    const { body: cancelled } = await f
      .post(path + '/cancel')
      .send({ reason: 'Wrong order' })
      .expect(201);
    expect(cancelled).toMatchObject({
      status: 'cancelled',
      receivingStopped: false,
      items: [{ receivedQuantity: 0 }],
    });
    expect(cancelled.note).toContain('Original order note');
    expect(cancelled.note).toContain('Wrong order');
    const { body: replay } = await f
      .post(path + '/cancel')
      .send({ reason: 'Duplicate request' })
      .expect(201);
    expect(replay.note).toBe(cancelled.note);
    await f
      .post(path + '/receive')
      .send({
        items: [{ variantId: f.item.variantId.toString(), quantity: 1 }],
      })
      .expect(409);
    await expect(
      database.prisma.inventoryLevel.findUniqueOrThrow({
        where: { variantId: f.item.variantId },
      }),
    ).resolves.toMatchObject({ quantity: 10 });
  });

  it('serializes stopping with receipts and keeps the quantities already received', async () => {
    const f = await fixture();
    const { body: draft } = await f.createOrder().expect(201);
    const path = `purchase-orders/${draft.id}`;
    await f.post(path + '/order').expect(201);
    const receive = () =>
      f.post(path + '/receive').send({
        items: [{ variantId: f.item.variantId.toString(), quantity: 1 }],
      });
    await receive().expect(201);
    await f
      .post(path + '/cancel')
      .send({ reason: 'Already received' })
      .expect(409);

    const [receipt, { body: stopped }] = await Promise.all([
      receive(),
      f
        .post(path + '/stop-receiving')
        .send({ reason: 'Supplier cannot deliver' })
        .expect(201),
    ]);
    expect([201, 409]).toContain(receipt.status);
    const receivedQuantity = receipt.status === 201 ? 2 : 1;
    expect(stopped).toMatchObject({
      status: 'ordered',
      receivingStopped: true,
      items: [{ quantity: 4, receivedQuantity }],
    });
    expect(stopped.note).toContain('Supplier cannot deliver');
    const { body: replay } = await f
      .post(path + '/stop-receiving')
      .send({ reason: 'Duplicate request' })
      .expect(201);
    expect(replay.note).toBe(stopped.note);
    await receive().expect(409);
    await expect(
      database.prisma.inventoryLevel.findUniqueOrThrow({
        where: { variantId: f.item.variantId },
      }),
    ).resolves.toMatchObject({ quantity: 10 + receivedQuantity });
  });

  it('partially updates supplier details and rejects edits across stores', async () => {
    const f = await fixture();
    const foreign = await fixture();
    const patch = (supplierId: bigint) =>
      f
        .api()
        .patch(`/stores/${f.storeId}/suppliers/${supplierId}`)
        .auth(f.token, { type: 'bearer' });
    const { body } = await patch(f.supplier.id)
      .send({
        name: ' Supplier updated ',
        phone: null,
        email: 'CONTACT@EXAMPLE.TEST',
      })
      .expect(200);
    expect(body).toMatchObject({
      name: 'Supplier updated',
      phone: null,
      email: 'contact@example.test',
      note: 'Original note',
    });
    await patch(f.supplier.id).send({}).expect(400);
    await patch(foreign.supplier.id).send({ name: 'Foreign edit' }).expect(404);
  });
});
