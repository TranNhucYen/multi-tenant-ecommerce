import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { CustomerAuthModule } from '../src/customer-auth/customer-auth.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';

const accessSecret = 'customer-e2e-access-key';
const password = 'Example-test-password';
type Session = {
  accessToken: string;
  refreshToken: string;
  customer: { id: string; storeId: string };
};

describeWithDatabase('Storefront customer accounts (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;

  beforeAll(async () => {
    database = await openTestDatabase();
    const module = await Test.createTestingModule({
      imports: [
        CustomerAuthModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: accessSecret,
              JWT_REFRESH_SECRET: 'customer-e2e-refresh-key',
              STOREFRONT_BASE_DOMAIN: 'shops.example.test',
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

  async function createStore() {
    const slug = `shop-${randomUUID()}`;
    const owner = await database.prisma.user.create({
      data: {
        email: `${slug}@example.test`,
        fullName: 'Seller',
        password: 'fixture',
        type: 'seller',
      },
    });
    const store = await database.prisma.store.create({
      data: { name: slug, slug, ownerId: owner.id },
    });
    const group = await database.prisma.customerGroup.create({
      data: { storeId: store.id, name: 'Default group', isDefault: true },
    });
    return { ...store, groupId: group.id, route: `/storefront/${slug}/auth` };
  }

  function register(route: string, email: string, fullName = 'Customer') {
    return api().post(`${route}/register`).send({ email, fullName, password });
  }

  it('registers directly, rejects duplicate email and signs in through custom and platform domains', async () => {
    const store = await createStore();
    const domain = `${store.slug}.example.test`;
    await database.prisma.storeDomain.create({
      data: { storeId: store.id, domain },
    });
    const email = 'My_Customer@example.test';
    const route = `/storefront/${domain.toUpperCase()}/auth`;
    const attempts = await Promise.all([
      register(route, email),
      register(store.route, email.toLowerCase()),
    ]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([201, 409]);
    const { body } = attempts.find(({ status }) => status === 201)!;
    const session = body as Session;
    const account = await database.prisma.customer.findUniqueOrThrow({
      where: { id: BigInt(session.customer.id) },
    });
    expect(account.email).toBe(email.toLowerCase());
    expect(account.customerGroupId).toBe(store.groupId);
    expect(account.password).toMatch(/^\$argon2id\$/);
    expect(session.customer).not.toHaveProperty('password');

    await api()
      .post(`/storefront/${store.slug}.shops.example.test/auth/login`)
      .send({ email, password })
      .expect(200);
    await api()
      .post(`${route}/login`)
      .send({ email: 'MyXCustomer@example.test', password })
      .expect(401);
    await api()
      .post(`${route}/login`)
      .send({ email, password: 'wrong password' })
      .expect(401);
  });

  it('keeps an existing POS profile unchanged when someone registers with its email', async () => {
    const store = await createStore();
    const group = await database.prisma.customerGroup.create({
      data: { storeId: store.id, name: 'VIP' },
    });
    const pos = await database.prisma.customer.create({
      data: {
        storeId: store.id,
        customerGroupId: group.id,
        fullName: 'Existing POS customer',
        email: 'OLD@example.test',
      },
    });
    await api()
      .post(`${store.route}/login`)
      .send({ email: 'old@example.test', password })
      .expect(401);
    await register(store.route, 'old@example.test').expect(409);
    await expect(
      database.prisma.customer.findMany({ where: { storeId: store.id } }),
    ).resolves.toMatchObject([
      {
        id: pos.id,
        customerGroupId: group.id,
        fullName: pos.fullName,
        password: null,
      },
    ]);
  });

  it('allows the same email in different stores and prevents tokens from crossing stores or purposes', async () => {
    const [first, second] = [await createStore(), await createStore()];
    const email = 'shared@example.test';
    const firstResponse = await register(
      first.route,
      email,
      'First customer',
    ).expect(201);
    const secondResponse = await register(
      second.route,
      email,
      'Second customer',
    ).expect(201);
    const firstSession = firstResponse.body as Session;
    const secondSession = secondResponse.body as Session;
    expect(firstSession.customer.id).not.toBe(secondSession.customer.id);
    expect(secondSession.customer.storeId).toBe(second.id.toString());

    await api()
      .get(`${first.route}/me`)
      .auth(firstSession.accessToken, { type: 'bearer' })
      .expect(200, firstSession.customer);
    await api()
      .get(`${second.route}/me`)
      .auth(firstSession.accessToken, { type: 'bearer' })
      .expect(401);
    await api()
      .get(`${first.route}/me`)
      .auth(firstSession.refreshToken, { type: 'bearer' })
      .expect(401);
    const sellerToken = new JwtService().sign(
      { sub: first.ownerId.toString(), type: 'access' },
      { secret: accessSecret },
    );
    await api()
      .get(`${first.route}/me`)
      .auth(sellerToken, { type: 'bearer' })
      .expect(401);
    await api()
      .post(`${first.route}/refresh`)
      .send({ refreshToken: firstSession.refreshToken })
      .expect(200);
    await api()
      .post(`${second.route}/refresh`)
      .send({ refreshToken: firstSession.refreshToken })
      .expect(401);

    await database.prisma.store.update({
      where: { id: first.id },
      data: { status: 'suspended' },
    });
    await api()
      .get(`${first.route}/me`)
      .auth(firstSession.accessToken, { type: 'bearer' })
      .expect(403);
    await api()
      .post(`${first.route}/login`)
      .send({ email, password })
      .expect(403);
  });
});
