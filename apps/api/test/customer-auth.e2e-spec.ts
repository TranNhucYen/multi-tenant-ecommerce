import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { OrdersModule } from '../src/orders/orders.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';

const accessSecret = 'customer-e2e-access-key';
const password = 'Example-test-password';
const deliveryAddress = {
  receiverName: 'Recipient',
  receiverPhone: '0901234567',
  province: 'Province',
  district: 'District',
  ward: 'Ward',
  addressLine: '123 Main Street',
};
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
        OrdersModule,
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
    await database.prisma.storeSetting.create({ data: { storeId: store.id } });
    const group = await database.prisma.customerGroup.create({
      data: { storeId: store.id, name: 'Default group', isDefault: true },
    });
    return { ...store, groupId: group.id, route: `/storefront/${slug}/auth` };
  }

  function register(route: string, email: string, fullName = 'Customer') {
    return api().post(`${route}/register`).send({ email, fullName, password });
  }

  async function createSellingUnit(storeId: bigint) {
    const { prisma } = database;
    const category = await prisma.category.create({
      data: { storeId, name: 'Groceries' },
    });
    const product = await prisma.product.create({
      data: {
        storeId,
        categoryId: category.id,
        name: 'Tea',
        isPublished: true,
      },
    });
    const variant = await prisma.productVariant.create({
      data: { storeId, productId: product.id, name: 'Green tea', sku: 'TEA' },
    });
    const unit = await prisma.unit.create({ data: { storeId, name: 'Box' } });
    const sellingUnit = await prisma.variantUnit.create({
      data: { storeId, unitId: unit.id, variantId: variant.id, price: 50_000, isBase: true },
    });
    await prisma.inventoryLevel.create({
      data: { storeId, variantId: variant.id, quantity: 5 },
    });
    return { sellingUnit, product, variant };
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

  it('merges cart quantities, reads current prices and availability, and removes the line', async () => {
    const store = await createStore();
    const { sellingUnit, product, variant } = await createSellingUnit(store.id);
    const { body } = await register(store.route, 'cart@example.test').expect(
      201,
    );
    const authorization = {
      Authorization: `Bearer ${(body as Session).accessToken}`,
    };
    const route = `/storefront/${store.slug}/cart`;
    const variantUnitId = sellingUnit.id.toString();
    const add = (quantity: number) =>
      api()
        .post(`${route}/items`)
        .set(authorization)
        .send({ variantUnitId, quantity });

    await api().get(route).set(authorization).expect(200, []);
    const attempts = await Promise.all([add(1), add(2)]);
    expect(attempts.map(({ status }) => status)).toEqual([201, 201]);
    const cart = await api().get(route).set(authorization).expect(200);
    expect(cart.body).toEqual([
      expect.objectContaining({
        variantUnitId,
        quantity: 3,
        unitPrice: '50000',
        available: true,
      }),
    ]);

    await add(3).expect(409);
    await database.prisma.variantUnit.update({
      where: { id: sellingUnit.id },
      data: { price: 60_000 },
    });
    await database.prisma.inventoryLevel.update({
      where: { variantId: variant.id },
      data: { quantity: 2 },
    });
    const repriced = await api().get(route).set(authorization).expect(200);
    expect(repriced.body).toEqual([
      expect.objectContaining({
        variantUnitId,
        quantity: 3,
        unitPrice: '60000',
        available: false,
      }),
    ]);
    await api()
      .delete(`${route}/items/${variantUnitId}`)
      .set(authorization)
      .expect(204);
    await api().get(route).set(authorization).expect(200, []);

    await database.prisma.product.update({
      where: { id: product.id },
      data: { isPublished: false },
    });
    await add(1).expect(409);
  });

  it('keeps customer carts private within and across storefronts', async () => {
    const [first, second] = [await createStore(), await createStore()];
    const { sellingUnit } = await createSellingUnit(first.id);
    const foreign = await createSellingUnit(second.id);
    const ownResponse = await register(
      first.route,
      'owner@example.test',
    ).expect(201);
    const otherResponse = await register(
      first.route,
      'other@example.test',
    ).expect(201);
    const owner = ownResponse.body as Session;
    const other = otherResponse.body as Session;
    const cart = `/storefront/${first.slug}/cart`;
    const variantUnitId = sellingUnit.id.toString();
    const bearer = { type: 'bearer' } as const;

    await api().get(cart).expect(401);
    await api()
      .post(`${cart}/items`)
      .auth(owner.accessToken, bearer)
      .send({ variantUnitId, quantity: 1 })
      .expect(201);
    await api().get(cart).auth(other.accessToken, bearer).expect(200, []);
    await api()
      .post(`${cart}/items`)
      .auth(other.accessToken, bearer)
      .send({ variantUnitId, quantity: 1, customerId: owner.customer.id })
      .expect(400);
    await api()
      .delete(`${cart}/items/${variantUnitId}`)
      .auth(other.accessToken, bearer)
      .expect(204);
    const original = await api()
      .get(cart)
      .auth(owner.accessToken, bearer)
      .expect(200);
    expect(original.body).toEqual([
      expect.objectContaining({ variantUnitId, quantity: 1 }),
    ]);

    await api()
      .get(`/storefront/${second.slug}/cart`)
      .auth(owner.accessToken, bearer)
      .expect(401);
    await api()
      .post(`${cart}/items`)
      .auth(owner.accessToken, bearer)
      .send({ variantUnitId: foreign.sellingUnit.id.toString(), quantity: 1 })
      .expect(404);
  });

  it('checks out at current prices, snapshots the address and returns the same order on retry', async () => {
    const { prisma } = database;
    const store = await createStore();
    const { sellingUnit, variant } = await createSellingUnit(store.id);
    await prisma.storeSetting.update({
      where: { storeId: store.id },
      data: { deductStockAt: 'created' },
    });
    const role = await prisma.role.create({
      data: { storeId: store.id, name: 'Owner' },
    });
    await prisma.storeMember.create({
      data: { storeId: store.id, userId: store.ownerId, roleId: role.id },
    });
    const promotion = await prisma.promotion.create({
      data: {
        storeId: store.id,
        createdBy: store.ownerId,
        name: 'Coupon',
        scope: 'order',
        discountType: 'fixed_amount',
        discountValue: 10_000,
        startsAt: new Date(Date.now() - 60_000),
        endsAt: new Date(Date.now() + 60_000),
        status: 'active',
      },
    });
    const coupon = await prisma.promotionCode.create({
      data: { storeId: store.id, promotionId: promotion.id, code: 'SAVE' },
    });
    const { body } = await register(
      store.route,
      'checkout@example.test',
    ).expect(201);
    const session = body as Session;
    const auth = { Authorization: `Bearer ${session.accessToken}` };
    const route = `/storefront/${store.slug}`;
    const addressResponse = await api()
      .post(`${route}/addresses`)
      .set(auth)
      .send(deliveryAddress)
      .expect(201);
    const { id: addressId } = addressResponse.body as { id: string };
    await api()
      .get(`${route}/addresses`)
      .set(auth)
      .expect(200, [{ ...deliveryAddress, id: addressId, isDefault: false }]);
    const line = { variantUnitId: sellingUnit.id.toString(), quantity: 2 };
    await api().post(`${route}/cart/items`).set(auth).send(line).expect(201);
    await prisma.variantUnit.update({
      where: { id: sellingUnit.id },
      data: { price: 60_000 },
    });
    await prisma.productVariant.update({
      where: { id: variant.id },
      data: { costPrice: 20_000 },
    });

    const data = { requestId: randomUUID(), addressId, codes: ['save'] };
    const checkout = () =>
      api().post(`${route}/cart/checkout`).set(auth).send(data);
    const orderResponse = await checkout().expect(201);
    expect(orderResponse.body).toMatchObject({
      status: 'pending',
      paymentStatus: 'unpaid',
      subtotal: '120000',
      discountAmount: '10000',
      shippingFee: '0',
      totalAmount: '110000',
      receiverName: deliveryAddress.receiverName,
      receiverPhone: deliveryAddress.receiverPhone,
      shippingAddress: '123 Main Street, Ward, District, Province',
      orderItems: [{ quantity: 2, unitPrice: '60000', lineTotal: '120000' }],
    });
    expect(orderResponse.body).not.toHaveProperty('promotionRedemptions');
    const receipt = orderResponse.body as { id: string; orderItems: unknown[] };
    expect(receipt.orderItems[0]).not.toHaveProperty('unitCost');
    await api().get(`${route}/cart`).set(auth).expect(200, []);

    await prisma.customerAddress.update({
      where: { id: BigInt(addressId) },
      data: { addressLine: 'New address' },
    });
    await api()
      .post(`${route}/cart/items`)
      .set(auth)
      .send({ ...line, quantity: 1 })
      .expect(201);
    await checkout().expect(201, orderResponse.body as object);
    const cartAfterRetry = await api()
      .get(`${route}/cart`)
      .set(auth)
      .expect(200);
    expect(cartAfterRetry.body).toEqual([
      expect.objectContaining({ quantity: 1 }),
    ]);
    const persisted = await prisma.order.findUniqueOrThrow({
      where: { id: BigInt(receipt.id) },
      include: { orderItems: true, orderStatusLogs: true },
    });
    expect(persisted).toMatchObject({
      channel: 'online',
      customerId: BigInt(session.customer.id),
      createdBy: null,
      orderStatusLogs: [{ status: 'pending', createdBy: null }],
    });
    expect(persisted.orderItems[0]?.unitCost.toString()).toBe('20000');
    await expect(
      prisma.stockMovement.count({
        where: { storeId: store.id, type: 'sale_out' },
      }),
    ).resolves.toBe(1);
    await expect(
      prisma.inventoryLevel.findUnique({ where: { variantId: variant.id } }),
    ).resolves.toMatchObject({ quantity: 3 });
    await expect(
      prisma.promotionCode.findUnique({ where: { id: coupon.id } }),
    ).resolves.toMatchObject({ usedCount: 1 });
    await expect(
      prisma.promotionRedemption.count({ where: { orderId: persisted.id } }),
    ).resolves.toBe(1);
    await expect(
      prisma.order.count({ where: { storeId: store.id } }),
    ).resolves.toBe(1);
  });

  it('rejects foreign addresses, client pricing and stale stock while preserving the cart', async () => {
    const { prisma } = database;
    const store = await createStore();
    const { sellingUnit, variant } = await createSellingUnit(store.id);
    const ownResponse = await register(
      store.route,
      'buyer@example.test',
    ).expect(201);
    const otherResponse = await register(
      store.route,
      'other-buyer@example.test',
    ).expect(201);
    const ownAuth = {
      Authorization: `Bearer ${(ownResponse.body as Session).accessToken}`,
    };
    const otherAuth = {
      Authorization: `Bearer ${(otherResponse.body as Session).accessToken}`,
    };
    const route = `/storefront/${store.slug}`;
    const data = { requestId: randomUUID() };
    const checkout = (extra = {}) =>
      api()
        .post(`${route}/cart/checkout`)
        .set(ownAuth)
        .send({ ...data, ...extra });

    await checkout().expect(400);
    const address = await api()
      .post(`${route}/addresses`)
      .set(otherAuth)
      .send(deliveryAddress)
      .expect(201);
    const { id: addressId } = address.body as { id: string };
    await api().get(`${route}/addresses`).set(ownAuth).expect(200, []);
    await api()
      .post(`${route}/cart/items`)
      .set(ownAuth)
      .send({ variantUnitId: sellingUnit.id.toString(), quantity: 2 })
      .expect(201);
    await checkout({ addressId }).expect(404);
    await checkout({ shippingFee: '100' }).expect(400);
    await checkout({
      customerId: (otherResponse.body as Session).customer.id,
    }).expect(400);

    await prisma.inventoryLevel.update({
      where: { variantId: variant.id },
      data: { quantity: 1 },
    });
    await checkout().expect(409);
    const cart = await api().get(`${route}/cart`).set(ownAuth).expect(200);
    expect(cart.body).toEqual([
      expect.objectContaining({ quantity: 2, available: false }),
    ]);
    await expect(
      prisma.order.count({ where: { storeId: store.id } }),
    ).resolves.toBe(0);

    await prisma.inventoryLevel.update({
      where: { variantId: variant.id },
      data: { quantity: 2 },
    });
    await checkout().expect(201);
    await api().get(`${route}/cart`).set(ownAuth).expect(200, []);
    await expect(
      prisma.inventoryLevel.findUnique({ where: { variantId: variant.id } }),
    ).resolves.toMatchObject({ quantity: 2 });
    await expect(
      prisma.stockMovement.count({
        where: { storeId: store.id, type: 'sale_out' },
      }),
    ).resolves.toBe(0);
  });
});
