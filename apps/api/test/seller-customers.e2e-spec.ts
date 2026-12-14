import type { Server } from 'node:http';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { OrdersModule } from '../src/orders/orders.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'seller-customers-test-key';

describeWithDatabase('Seller customer search (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let firstStore: Awaited<ReturnType<typeof seedCheckout>>;
  let otherStore: typeof firstStore;

  beforeAll(async () => {
    database = await openTestDatabase();
    const { prisma } = database;
    firstStore = await seedCheckout(prisma);
    otherStore = await seedCheckout(prisma);
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: {
        userId_storeId: {
          userId: firstStore.actorId,
          storeId: firstStore.storeId,
        },
      },
    });
    const { id: permissionId } = await prisma.permission.create({
      data: { code: 'customer:view' },
    });
    await prisma.rolePermission.create({ data: { roleId, permissionId } });
    const module = await Test.createTestingModule({
      imports: [
        OrdersModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [() => ({ JWT_ACCESS_SECRET: secret })],
        }),
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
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

  function customers(storeId = firstStore.storeId) {
    return request(app.getHttpServer()).get(`/stores/${storeId}/customers`);
  }

  function addresses(customerId: bigint, storeId = firstStore.storeId) {
    return request(app.getHttpServer()).get(
      `/stores/${storeId}/customers/${customerId}/addresses`,
    );
  }

  function token(actorId = firstStore.actorId) {
    return new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
  }

  it('finds active customers in the current store by partial name, email or phone', async () => {
    const { prisma } = database;
    const [active, locked] = firstStore.shoppers;
    const fields = {
      fullName: 'Lan Phạm',
      email: 'Lan_Pham@example.test',
      phone: '0912345678',
    };
    await prisma.customer.update({
      where: { id: active.customerId },
      data: { ...fields, password: 'fixture-secret' },
    });
    await prisma.customer.update({
      where: { id: locked.customerId },
      data: { fullName: fields.fullName, status: 'locked' },
    });
    await prisma.customer.update({
      where: { id: otherStore.shoppers[0].customerId },
      data: fields,
    });

    for (const search of [' lAN ', 'lan_pham@', '23456']) {
      await customers()
        .auth(token(), { type: 'bearer' })
        .query({ search })
        .expect(200, [{ id: active.customerId.toString(), ...fields }]);
    }
    await customers()
      .auth(token(), { type: 'bearer' })
      .query({ search: '%_' })
      .expect(200, []);
  });

  it('returns the default customer before typing and validates the search term', async () => {
    const { id } = await database.prisma.customer.update({
      where: { id: firstStore.shoppers[0].customerId },
      data: { fullName: 'Khách lẻ', isDefault: true },
    });
    const { body } = await customers()
      .auth(token(), { type: 'bearer' })
      .expect(200);
    expect(body).toEqual([
      expect.objectContaining({ id: id.toString(), fullName: 'Khách lẻ' }),
    ]);
    await customers()
      .auth(token(), { type: 'bearer' })
      .query({ search: 'a' })
      .expect(400);
  });

  it('enforces authentication, customer permission and store membership', async () => {
    await customers().expect(401);
    await customers(otherStore.storeId)
      .auth(token(), { type: 'bearer' })
      .expect(403);
    await customers(otherStore.storeId)
      .auth(token(otherStore.actorId), { type: 'bearer' })
      .expect(403);
  });

  it('lists only the selected customer addresses in the authorized store', async () => {
    const { prisma } = database;
    const [customer, anotherCustomer] = firstStore.shoppers;
    const [foreignCustomer] = otherStore.shoppers;
    const address = {
      receiverName: 'Lan Phạm',
      receiverPhone: '0912345678',
      addressLine: '12 Nguyễn Huệ',
      ward: 'Bến Nghé',
      district: 'Quận 1',
      province: 'TP Hồ Chí Minh',
    };
    await prisma.customerAddress.createMany({
      data: [
        {
          ...address,
          storeId: firstStore.storeId,
          customerId: customer.customerId,
          isDefault: true,
        },
        {
          ...address,
          storeId: firstStore.storeId,
          customerId: customer.customerId,
          addressLine: '20 Lê Lợi',
        },
        {
          ...address,
          storeId: firstStore.storeId,
          customerId: anotherCustomer.customerId,
        },
        {
          ...address,
          storeId: otherStore.storeId,
          customerId: foreignCustomer.customerId,
        },
      ],
    });
    const { body } = await addresses(customer.customerId)
      .auth(token(), { type: 'bearer' })
      .expect(200);
    expect(body).toEqual([
      { ...address, id: expect.any(String), isDefault: true },
      {
        ...address,
        id: expect.any(String),
        addressLine: '20 Lê Lợi',
        isDefault: false,
      },
    ]);
    await addresses(foreignCustomer.customerId)
      .auth(token(), { type: 'bearer' })
      .expect(200, []);
    await addresses(foreignCustomer.customerId, otherStore.storeId)
      .auth(token(otherStore.actorId), { type: 'bearer' })
      .expect(403);
    await addresses(customer.customerId).expect(401);
  });
});
