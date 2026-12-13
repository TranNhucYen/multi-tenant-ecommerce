import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { AuthorizationModule } from '../src/authorization/authorization.module';
import { CatalogModule } from '../src/catalog/catalog.module';
import { InventoryModule } from '../src/inventory/inventory.module';
import { OrdersModule } from '../src/orders/orders.module';
import { PlatformAdminModule } from '../src/platform-admin/platform-admin.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { SalesReturnsModule } from '../src/sales-returns/sales-returns.module';
import { ShippingModule } from '../src/shipping/shipping.module';
import { StoresModule } from '../src/stores/stores.module';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'store-suspension-access-key';
const permissions = [
  'product:view',
  'product:create',
  'category:manage',
  'role:manage',
  'inventory:view',
  'store:update_settings',
  'order:view',
  'order:create',
  'order:update_status',
  'order:cancel',
  'payment:record',
  'shipping:manage',
  'sales_return:manage',
];

describeWithDatabase('Suspended store policy (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let adminAuth: { Authorization: string };
  let permissionIds: bigint[];

  beforeAll(async () => {
    database = await openTestDatabase();
    const { prisma } = database;
    await prisma.permission.createMany({
      data: permissions.map((code) => ({ code })),
    });
    permissionIds = (
      await prisma.permission.findMany({ select: { id: true } })
    ).map(({ id }) => id);
    const admin = await prisma.user.create({
      data: {
        email: 'platform@example.test',
        fullName: 'Platform manager',
        password: 'fixture',
        type: 'admin',
        adminRole: 'manager',
      },
    });
    adminAuth = staffAuth(admin.id);
    const module = await Test.createTestingModule({
      imports: [
        PlatformAdminModule,
        StoresModule,
        AuthorizationModule,
        CatalogModule,
        InventoryModule,
        OrdersModule,
        ShippingModule,
        SalesReturnsModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: secret,
              JWT_REFRESH_SECRET: 'store-suspension-refresh-key',
            }),
          ],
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

  function api() {
    return request(app.getHttpServer());
  }

  function staffAuth(userId: bigint) {
    const token = new JwtService().sign(
      { sub: userId.toString(), type: 'access' },
      { secret },
    );
    return { Authorization: `Bearer ${token}` };
  }

  async function fixture() {
    const { prisma } = database;
    const { storeId, actorId, shoppers, productId } =
      await seedCheckout(prisma);
    const store = await prisma.store.findUniqueOrThrow({
      where: { id: storeId },
    });
    const { categoryId } = await prisma.product.findUniqueOrThrow({
      where: { id_storeId: { id: productId, storeId } },
    });
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: actorId, storeId } },
    });
    await prisma.rolePermission.createMany({
      data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
    });
    const shopper = shoppers[0];
    const customer = await prisma.customer.findUniqueOrThrow({
      where: { id_storeId: { id: shopper.customerId, storeId } },
    });
    await prisma.customerGroup.update({
      where: { id_storeId: { id: customer.customerGroupId, storeId } },
      data: { isDefault: true },
    });
    const method = await prisma.paymentMethod.create({
      data: { storeId, name: 'Bank', type: 'bank_transfer' },
    });
    return {
      store,
      shopper,
      categoryId,
      methodId: method.id.toString(),
      auth: staffAuth(actorId),
      staffPath: `/stores/${storeId}`,
      publicPath: `/storefront/${store.slug}`,
    };
  }

  function setStatus(
    f: Awaited<ReturnType<typeof fixture>>,
    status: 'active' | 'suspended',
  ) {
    return api()
      .patch(`/admin/stores/${f.store.id}/status`)
      .set(adminAuth)
      .send({ status, reason: 'Platform review' })
      .expect(200);
  }

  it('publishes the suspension notice, blocks business writes, keeps reads and reopens the store', async () => {
    const f = await fixture();
    const customer = await api()
      .post(`${f.publicPath}/auth/register`)
      .send({
        email: 'customer@example.test',
        fullName: 'Customer',
        password: 'TestPassword123',
      })
      .expect(201);
    const customerAuth = {
      Authorization: `Bearer ${(customer.body as { accessToken: string }).accessToken}`,
    };
    await api()
      .post(`${f.publicPath}/cart/items`)
      .set(customerAuth)
      .send({ variantUnitId: f.shopper.variantUnitId.toString(), quantity: 1 })
      .expect(201);

    await setStatus(f, 'suspended');
    await api()
      .get(f.publicPath)
      .expect('Cache-Control', 'no-store')
      .expect(200, {
        name: f.store.name,
        slug: f.store.slug,
        status: 'suspended',
        acceptsOrders: false,
      });
    await api()
      .post(`${f.publicPath}/cart/checkout`)
      .set(customerAuth)
      .send({ requestId: randomUUID() })
      .expect(403);
    await api()
      .post(`${f.staffPath}/orders/manual`)
      .set(f.auth)
      .send({
        requestId: randomUUID(),
        customerId: f.shopper.customerId.toString(),
        items: [
          { variantUnitId: f.shopper.variantUnitId.toString(), quantity: 1 },
        ],
      })
      .expect(403);
    await api()
      .post(`${f.staffPath}/products`)
      .set(f.auth)
      .send({
        name: 'New product',
        categoryId: f.categoryId.toString(),
        variants: [{ sku: 'NEW-SKU', baseUnitName: 'Each', price: '1000' }],
      })
      .expect(403);
    await api()
      .post(`${f.staffPath}/categories`)
      .set(f.auth)
      .send({ name: 'New category' })
      .expect(403);
    await api()
      .patch(`${f.staffPath}/categories/${f.categoryId}`)
      .set(f.auth)
      .send({ name: 'Rename' })
      .expect(403);
    await api()
      .delete(`${f.staffPath}/categories/${f.categoryId}`)
      .set(f.auth)
      .expect(403);
    await api()
      .post(`${f.staffPath}/roles`)
      .set(f.auth)
      .send({ name: 'New role' })
      .expect(403);
    await api()
      .patch(`${f.staffPath}/settings`)
      .set(f.auth)
      .send({ shippingEnabled: false })
      .expect(403);
    await api().get(`${f.staffPath}/orders`).set(f.auth).expect(200);
    await api().get(`${f.staffPath}/products`).set(f.auth).expect(200);
    await api()
      .get(`${f.staffPath}/inventory/${f.shopper.variantId}`)
      .set(f.auth)
      .expect(200);

    await setStatus(f, 'active');
    await api().get(f.publicPath).expect(200, {
      name: f.store.name,
      slug: f.store.slug,
      status: 'active',
      acceptsOrders: true,
    });
    await api()
      .post(`${f.staffPath}/categories`)
      .set(f.auth)
      .send({ name: 'New category' })
      .expect(201);
    const cart = await api()
      .get(`${f.publicPath}/cart`)
      .set(customerAuth)
      .expect(200);
    expect(cart.body).toMatchObject([{ quantity: 1 }]);
  });

  it('allows controlled COD settlement, cancellation refunds and return refunds while suspended', async () => {
    const f = await fixture();
    const { prisma } = database;
    const orderData = {
      storeId: f.store.id,
      customerId: f.shopper.customerId,
      channel: 'online' as const,
      subtotal: '100',
      totalAmount: '100',
      shippingAddress: '123 Main Street',
    };
    const [deliveredOrder, pending, sold] = [
      await prisma.order.create({
        data: { ...orderData, code: randomUUID(), status: 'processing' },
      }),
      await prisma.order.create({
        data: { ...orderData, code: randomUUID(), status: 'pending' },
      }),
      await prisma.order.create({
        data: { ...orderData, code: randomUUID(), status: 'completed' },
      }),
    ];
    const item = await prisma.orderItem.create({
      data: {
        storeId: f.store.id,
        orderId: sold.id,
        variantId: f.shopper.variantId,
        productName: 'Tea',
        variantName: 'First',
        sku: 'First',
        unitName: 'Each',
        quantity: 1,
        baseQuantity: 1,
        unitPrice: '100',
        lineTotal: '100',
      },
    });
    const carrier = await prisma.shippingCarrier.create({
      data: { storeId: f.store.id, name: 'Carrier' },
    });
    const deliveredPath = `${f.staffPath}/orders/${deliveredOrder.id}`;
    const pendingPath = `${f.staffPath}/orders/${pending.id}`;
    const soldPath = `${f.staffPath}/orders/${sold.id}`;
    const payment = (amount: string) => ({
      requestId: randomUUID(),
      paymentMethodId: f.methodId,
      amount,
      evidence: 'Bank statement reference',
    });
    for (const [path, amount] of [
      [deliveredPath, '40'],
      [pendingPath, '20'],
      [soldPath, '100'],
    ] as const) {
      await api()
        .post(`${path}/payments`)
        .set(f.auth)
        .send(payment(amount))
        .expect(201);
    }
    const shipping = await api()
      .post(`${deliveredPath}/shipments`)
      .set(f.auth)
      .send({ carrierId: carrier.id.toString(), collectOnDelivery: true })
      .expect(201);
    const shipmentId = (shipping.body as { id: string }).id;
    await setStatus(f, 'suspended');
    await api()
      .post(`${deliveredPath}/payments`)
      .set(f.auth)
      .send(payment('60'))
      .expect(403);
    await api()
      .patch(`${pendingPath}/status`)
      .set(f.auth)
      .send({ status: 'confirmed' })
      .expect(403);
    await api()
      .post(`${deliveredPath}/shipments`)
      .set(f.auth)
      .send({ carrierId: carrier.id.toString(), collectOnDelivery: true })
      .expect(403);

    const codPath = `${deliveredPath}/shipments/${shipmentId}/cod-settlements`;
    await api().post(codPath).set(f.auth).send(payment('60')).expect(409);
    for (const status of ['picked_up', 'in_transit', 'delivered']) {
      await api()
        .patch(`${deliveredPath}/shipments/${shipmentId}/status`)
        .set(f.auth)
        .send({ status })
        .expect(200);
    }
    await api().post(codPath).set(f.auth).send(payment('61')).expect(409);
    const cod = payment('60');
    const receipt = await api().post(codPath).set(f.auth).send(cod).expect(201);
    expect(receipt.body).toMatchObject({ paymentStatus: 'paid' });
    await api()
      .post(codPath)
      .set(f.auth)
      .send(cod)
      .expect(201, receipt.body as object);
    const orderAfterSettlement = await api()
      .get(deliveredPath)
      .set(f.auth)
      .expect(200);
    expect(orderAfterSettlement.body).toMatchObject({
      paymentStatus: 'paid',
      payments: expect.arrayContaining([
        expect.objectContaining({
          amount: '60',
          note: `COD settlement for shipment ${shipmentId} | ${cod.requestId} | ${cod.evidence}`,
        }),
      ]),
    });
    await expect(
      prisma.payment.count({
        where: { storeId: f.store.id, orderId: deliveredOrder.id },
      }),
    ).resolves.toBe(2);

    await api()
      .post(`${pendingPath}/cancel`)
      .set(f.auth)
      .send({
        reason: 'Customer requested cancellation',
        stockRecovered: false,
      })
      .expect(200);
    const cancellation = await api()
      .post(`${pendingPath}/cancellation-refunds`)
      .set(f.auth)
      .send(payment('20'))
      .expect(201);
    expect(cancellation.body).toMatchObject({
      status: 'cancelled',
      paymentStatus: 'refunded',
    });

    const created = await api()
      .post(`${soldPath}/sales-returns`)
      .set(f.auth)
      .send({
        code: randomUUID(),
        reason: 'Customer returned the item',
        items: [
          { orderItemId: item.id.toString(), quantity: 1, restock: false },
        ],
      })
      .expect(201);
    const returnPath = `${soldPath}/sales-returns/${(created.body as { id: string }).id}`;
    await api().post(`${returnPath}/complete`).set(f.auth).send({}).expect(200);
    const refund = await api()
      .post(`${returnPath}/refunds`)
      .set(f.auth)
      .send(payment('100'))
      .expect(201);
    expect(refund.body).toMatchObject({
      refundedAmount: '100',
      paymentStatus: 'refunded',
    });
  });
});
