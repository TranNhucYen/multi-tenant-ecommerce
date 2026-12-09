import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { PERMISSIONS } from '../src/authorization/permission-catalog';
import { OrdersModule } from '../src/orders/orders.module';
import { PrismaExceptionFilter } from '../src/prisma/prisma-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { ShippingModule } from '../src/shipping/shipping.module';
import { SELF_DELIVERY_NAME } from '../src/shipping/shipping.constants';
import { StoresModule } from '../src/stores/stores.module';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'shipping-test-access-key';

describeWithDatabase('Manual shipments (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;

  beforeAll(async () => {
    database = await openTestDatabase();
    await database.prisma.permission.createMany({
      data: Object.keys(PERMISSIONS).map((code) => ({ code })),
    });
    const module = await Test.createTestingModule({
      imports: [
        ShippingModule,
        OrdersModule,
        StoresModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [() => ({ JWT_ACCESS_SECRET: secret })],
        }),
      ],
      providers: [{ provide: APP_FILTER, useClass: PrismaExceptionFilter }],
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

  function authentication(actorId: bigint) {
    const token = new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
    return { Authorization: `Bearer ${token}` };
  }

  async function fixture() {
    const { prisma } = database;
    const { storeId, actorId, shoppers } = await seedCheckout(prisma);
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: actorId, storeId } },
    });
    const permissions = await prisma.permission.findMany({
      where: { code: { in: ['shipping:manage', 'payment:record'] } },
      select: { id: true },
    });
    await prisma.rolePermission.createMany({
      data: permissions.map(({ id }) => ({ roleId, permissionId: id })),
    });
    const carrier = await prisma.shippingCarrier.create({
      data: { storeId, name: SELF_DELIVERY_NAME },
    });
    const order = await prisma.order.create({
      data: {
        storeId,
        customerId: shoppers[0].customerId,
        code: randomUUID(),
        channel: 'online',
        status: 'confirmed',
        subtotal: 610_000,
        shippingFee: 30_000,
        totalAmount: 640_000,
        shippingAddress: '123 Main Street',
        receiverName: 'Customer',
        receiverPhone: '0901234567',
      },
    });
    return {
      storeId,
      order,
      carrierId: carrier.id.toString(),
      auth: authentication(actorId),
      orderPath: `/stores/${storeId}/orders/${order.id}`,
    };
  }

  it('creates a default self-delivery carrier and lets staff manage carrier settings', async () => {
    const seller = await database.prisma.user.create({
      data: {
        email: 'shipping-owner@example.test',
        fullName: 'Seller',
        password: 'fixture',
        type: 'seller',
      },
    });
    const auth = authentication(seller.id);
    const store = await api()
      .post('/stores')
      .set(auth)
      .send({ slug: 'shipping-demo', name: 'Shipping demo' })
      .expect(201);
    const { id: storeId } = store.body as { id: string };
    const carriers = `/stores/${storeId}/shipping-carriers`;
    const defaults = await api().get(carriers).set(auth).expect(200);
    expect(defaults.body).toEqual([
      expect.objectContaining({
        name: SELF_DELIVERY_NAME,
        trackingUrlTemplate: null,
        isActive: true,
      }),
    ]);
    await api()
      .post(carriers)
      .set(auth)
      .send({ name: 'Courier', trackingUrlTemplate: 'javascript:invalid' })
      .expect(400);
    const created = await api()
      .post(carriers)
      .set(auth)
      .send({
        name: 'Courier',
        trackingUrlTemplate:
          'https://courier.example.test/track/{trackingCode}',
      })
      .expect(201);
    const { id } = created.body as { id: string };
    await api().post(carriers).set(auth).send({ name: 'COURIER' }).expect(409);
    const disabled = await api()
      .patch(`${carriers}/${id}`)
      .set(auth)
      .send({ isActive: false })
      .expect(200);
    expect(disabled.body).toMatchObject({ id, isActive: false });
  });

  it('calculates COD from recorded payments, separates shipping costs and creates one shipment under contention', async () => {
    const f = await fixture();
    const method = await database.prisma.paymentMethod.create({
      data: { storeId: f.storeId, name: 'Bank', type: 'bank_transfer' },
    });
    await api()
      .post(`${f.orderPath}/payments`)
      .set(f.auth)
      .send({
        requestId: randomUUID(),
        paymentMethodId: method.id.toString(),
        amount: '200000',
        evidence: 'Bank receipt 123',
      })
      .expect(201);

    const path = `${f.orderPath}/shipments`;
    const create = () =>
      api().post(path).set(f.auth).send({
        carrierId: f.carrierId,
        collectOnDelivery: true,
        shippingCost: '22000',
      });
    const attempts = await Promise.all([create(), create()]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([201, 409]);
    const result = attempts.find(({ status }) => status === 201)!;
    expect(result.body).toMatchObject({
      carrierId: f.carrierId,
      status: 'pending',
      shippingCost: '22000',
      customerShippingFee: '30000',
      codAmount: '440000',
      events: [{ status: 'pending' }],
    });
    await api()
      .get(path)
      .set(f.auth)
      .expect(200, [result.body as object]);
    await expect(
      database.prisma.order.findUnique({ where: { id: f.order.id } }),
    ).resolves.toMatchObject({
      status: 'confirmed',
      paymentStatus: 'partial',
    });
    await expect(
      database.prisma.payment.count({ where: { orderId: f.order.id } }),
    ).resolves.toBe(1);
    await expect(
      database.prisma.stockMovement.count({ where: { storeId: f.storeId } }),
    ).resolves.toBe(0);
  });

  it('rejects delivery when disabled or when the order, address or carrier is ineligible', async () => {
    const [f, foreign] = [await fixture(), await fixture()];
    const { prisma } = database;
    const path = `${f.orderPath}/shipments`;
    const create = (carrierId = f.carrierId) =>
      api().post(path).set(f.auth).send({ carrierId, collectOnDelivery: true });

    await api()
      .post(path)
      .set(foreign.auth)
      .send({ carrierId: f.carrierId, collectOnDelivery: true })
      .expect(403);
    await create(foreign.carrierId).expect(404);
    await prisma.storeSetting.update({
      where: { storeId: f.storeId },
      data: { shippingEnabled: false },
    });
    await create().expect(409);
    await prisma.storeSetting.update({
      where: { storeId: f.storeId },
      data: { shippingEnabled: true },
    });
    await prisma.order.update({
      where: { id: f.order.id },
      data: { status: 'pending' },
    });
    await create().expect(409);
    await prisma.order.update({
      where: { id: f.order.id },
      data: { status: 'confirmed', shippingAddress: null },
    });
    await create().expect(409);
    await prisma.order.update({
      where: { id: f.order.id },
      data: { shippingAddress: '123 Main Street' },
    });
    await prisma.shippingCarrier.update({
      where: { id: BigInt(f.carrierId) },
      data: { isActive: false },
    });
    await create().expect(409);
    await api().get(path).set(f.auth).expect(200, []);
  });

  it('permits delivery without COD and preserves failed attempts while blocking any shipment after delivery', async () => {
    const f = await fixture();
    const { prisma } = database;
    const path = `${f.orderPath}/shipments`;
    const create = () =>
      api()
        .post(path)
        .set(f.auth)
        .send({ carrierId: f.carrierId, collectOnDelivery: false });
    const first = await create().expect(201);
    const { id: firstId } = first.body as { id: string };
    expect(first.body).toMatchObject({ codAmount: '0' });
    await prisma.shipment.update({
      where: { id: BigInt(firstId) },
      data: { status: 'failed' },
    });

    const replacement = await create().expect(201);
    const { id: nextId } = replacement.body as { id: string };
    expect(nextId).not.toBe(firstId);
    await prisma.shipment.update({
      where: { id: BigInt(nextId) },
      data: { status: 'delivered' },
    });
    await create().expect(409);
    const history = await api().get(path).set(f.auth).expect(200);
    expect(history.body).toMatchObject([
      { id: nextId, status: 'delivered' },
      { id: firstId, status: 'failed' },
    ]);
    await expect(
      prisma.payment.count({ where: { orderId: f.order.id } }),
    ).resolves.toBe(0);
  });
});
