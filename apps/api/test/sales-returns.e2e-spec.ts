import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service';
import { SalesReturnsModule } from '../src/sales-returns/sales-returns.module';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'sales-returns-test-key';

describeWithDatabase('Sales return documents (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let permissionId: bigint;

  beforeAll(async () => {
    database = await openTestDatabase();
    const permission = await database.prisma.permission.create({
      data: { code: 'sales_return:manage' },
    });
    permissionId = permission.id;
    const module = await Test.createTestingModule({
      imports: [
        SalesReturnsModule,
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

  async function fixture(paid = '160') {
    const { prisma } = database;
    const { storeId, actorId, shoppers, code } = await seedCheckout(prisma);
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: actorId, storeId } },
    });
    await prisma.rolePermission.create({ data: { roleId, permissionId } });
    const order = await prisma.order.create({
      data: {
        storeId,
        customerId: shoppers[0].customerId,
        code: randomUUID(),
        channel: 'online',
        status: 'completed',
        paymentStatus: paid === '160' ? 'paid' : 'partial',
        subtotal: '150.01',
        discountAmount: '0.01',
        shippingFee: '10',
        totalAmount: '160',
      },
    });
    const [shirts, hat] = [
      await prisma.orderItem.create({
        data: {
          storeId,
          orderId: order.id,
          variantId: shoppers[0].variantId,
          productName: 'Shirt',
          variantName: 'First',
          sku: 'First',
          unitName: 'Pack',
          quantity: 3,
          conversionRate: 2,
          baseQuantity: 6,
          unitPrice: '40',
          unitCost: '20',
          discountAmount: '19.99',
          lineTotal: '100.01',
        },
      }),
      await prisma.orderItem.create({
        data: {
          storeId,
          orderId: order.id,
          variantId: shoppers[1].variantId,
          productName: 'Hat',
          variantName: 'Second',
          sku: 'Second',
          unitName: 'Each',
          quantity: 1,
          baseQuantity: 1,
          unitPrice: '50',
          lineTotal: '50',
        },
      }),
    ];
    await prisma.inventoryLevel.update({
      where: { variantId: shirts.variantId },
      data: { quantity: 4 },
    });
    const paymentMethod = await prisma.paymentMethod.create({
      data: { storeId, name: 'Cash', type: 'cash' },
    });
    await prisma.payment.create({
      data: {
        storeId,
        orderId: order.id,
        paymentMethodId: paymentMethod.id,
        amount: paid,
      },
    });
    await prisma.promotionCode.update({
      where: { id: code.id },
      data: { usedCount: 1 },
    });
    await prisma.promotionRedemption.create({
      data: {
        storeId,
        orderId: order.id,
        customerId: order.customerId,
        promotionId: code.promotionId,
        promotionCodeId: code.id,
        discountAmount: '0.01',
      },
    });
    const token = new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
    return {
      storeId,
      order,
      shirts,
      hat,
      paymentMethodId: paymentMethod.id.toString(),
      promotionCodeId: code.id,
      path: `/stores/${storeId}/orders/${order.id}/sales-returns`,
      auth: { Authorization: `Bearer ${token}` },
    };
  }

  function draft(
    f: Awaited<ReturnType<typeof fixture>>,
    orderItemId: bigint,
    quantity: number,
    restock = false,
  ) {
    return api()
      .post(f.path)
      .set(f.auth)
      .send({
        code: randomUUID(),
        reason: 'Customer returned the goods',
        items: [{ orderItemId: orderItemId.toString(), quantity, restock }],
      });
  }

  function complete(
    f: Awaited<ReturnType<typeof fixture>>,
    id: string,
    shippingRefundReason?: string,
  ) {
    return api()
      .post(`${f.path}/${id}/complete`)
      .set(f.auth)
      .send({ shippingRefundReason });
  }

  function recordRefund(
    f: Awaited<ReturnType<typeof fixture>>,
    returnId: string,
    amount: string,
    requestId = randomUUID(),
    paymentMethodId = f.paymentMethodId,
  ) {
    return api().post(`${f.path}/${returnId}/refunds`).set(f.auth).send({
      requestId,
      paymentMethodId,
      amount,
      evidence: 'Bank transfer reference 123',
    });
  }

  it('saves the distinct codes shown before creating concurrent drafts', async () => {
    const f = await fixture();
    const payload = {
      reason: 'Customer returned the goods',
      items: [
        { orderItemId: f.shirts.id.toString(), quantity: 1, restock: true },
      ],
    };
    const previews = await Promise.all(
      [1, 2].map(() =>
        api().post(`${f.path}/reserve-code`).set(f.auth).expect(201),
      ),
    );
    const drafts = await Promise.all(
      previews.map(({ body }) =>
        api()
          .post(f.path)
          .set(f.auth)
          .send({ ...payload, codeReservation: body.reservation })
          .expect(201),
      ),
    );
    expect(new Set(drafts.map(({ body }) => body.code)).size).toBe(2);
    expect(drafts.map(({ body }) => body.code)).toEqual(
      previews.map(({ body }) => body.code),
    );
    for (const { body: draft } of drafts) {
      expect(draft).toMatchObject({
        code: `THB-${String(draft.id).padStart(6, '0')}`,
        status: 'draft',
        items: [
          { orderItemId: f.shirts.id.toString(), quantity: 1, restock: true },
        ],
      });
    }
  });

  it('reserves quantities across concurrent drafts and releases a cancelled reservation', async () => {
    const f = await fixture();
    const foreign = await fixture();
    await draft(f, foreign.shirts.id, 1).expect(400);
    await api().get(f.path).set(foreign.auth).expect(403);
    const attempts = await Promise.all([
      draft(f, f.shirts.id, 2),
      draft(f, f.shirts.id, 2),
    ]);
    expect(attempts.map(({ status }) => status).sort()).toEqual([201, 409]);
    const active = attempts.find(({ status }) => status === 201)!;
    const { id } = active.body as { id: string };
    expect(active.body).toMatchObject({ status: 'draft', refundAmount: '0' });
    const cancel = () => api().post(`${f.path}/${id}/cancel`).set(f.auth);
    await cancel().expect(200);
    await cancel().expect(200);
    await complete(f, id).expect(409);
    await draft(f, f.shirts.id, 3).expect(201);
    await expect(
      database.prisma.stockMovement.count({ where: { storeId: f.storeId } }),
    ).resolves.toBe(0);
  });

  it('refunds net line values across partial returns, restocks once and keeps the code redeemed', async () => {
    const f = await fixture();
    const { prisma } = database;
    const firstDraft = await draft(f, f.shirts.id, 1, true).expect(201);
    const { id: firstId } = firstDraft.body as { id: string };
    await complete(f, firstId, 'Store sent the wrong goods').expect(409);
    const completions = await Promise.all([
      complete(f, firstId),
      complete(f, firstId),
    ]);
    expect(completions.map(({ status }) => status)).toEqual([200, 200]);
    expect(completions[0]?.body).toEqual(completions[1]?.body);
    expect(completions[0]?.body).toMatchObject({
      status: 'completed',
      refundAmount: '33.33',
    });

    for (const expected of ['33.33', '33.34']) {
      const next = await draft(f, f.shirts.id, 1).expect(201);
      const result = await complete(f, (next.body as { id: string }).id).expect(
        200,
      );
      expect(result.body).toMatchObject({ refundAmount: expected });
    }
    await draft(f, f.shirts.id, 1).expect(409);

    const last = await draft(f, f.hat.id, 1).expect(201);
    const lastId = (last.body as { id: string }).id;
    const shipping = await complete(
      f,
      lastId,
      'Store sent the wrong goods',
    ).expect(200);
    expect(shipping.body).toMatchObject({ refundAmount: '60' });
    await complete(f, lastId, 'Store sent the wrong goods').expect(
      200,
      shipping.body as object,
    );
    await expect(
      prisma.inventoryLevel.findUnique({
        where: { variantId: f.shirts.variantId },
      }),
    ).resolves.toMatchObject({ quantity: 6 });
    await expect(
      prisma.stockMovement.findMany({ where: { storeId: f.storeId } }),
    ).resolves.toMatchObject([
      {
        referenceId: BigInt(firstId),
        type: 'sales_return_in',
        referenceType: 'sales_return',
        quantityChange: 2,
      },
    ]);
    await expect(
      prisma.order.findUnique({ where: { id: f.order.id } }),
    ).resolves.toMatchObject({ status: 'completed', paymentStatus: 'paid' });
    await expect(
      prisma.cashTransaction.count({ where: { storeId: f.storeId } }),
    ).resolves.toBe(0);
    await expect(
      prisma.promotionCode.findUnique({ where: { id: f.promotionCodeId } }),
    ).resolves.toMatchObject({ usedCount: 1 });
    await expect(
      prisma.promotionRedemption.findFirst({ where: { orderId: f.order.id } }),
    ).resolves.toMatchObject({ cancelledAt: null });
  });

  it('caps approved refunds at the amount actually received and rejects returns on unsold orders', async () => {
    const f = await fixture('20');
    const { prisma } = database;
    await prisma.order.update({
      where: { id: f.order.id },
      data: { status: 'cancelled' },
    });
    await draft(f, f.shirts.id, 1).expect(409);
    await prisma.order.update({
      where: { id: f.order.id },
      data: { status: 'completed' },
    });
    const first = await draft(f, f.shirts.id, 1).expect(201);
    const refunded = await complete(
      f,
      (first.body as { id: string }).id,
    ).expect(200);
    expect(refunded.body).toMatchObject({ refundAmount: '20' });
    const second = await draft(f, f.hat.id, 1).expect(201);
    const next = await complete(f, (second.body as { id: string }).id).expect(
      200,
    );
    expect(next.body).toMatchObject({ refundAmount: '0' });
    await expect(
      prisma.cashTransaction.count({ where: { storeId: f.storeId } }),
    ).resolves.toBe(0);
  });

  it('records refund installments once and reports the outstanding amount for a return', async () => {
    const f = await fixture();
    const foreign = await fixture();
    const { prisma } = database;
    const document = await draft(f, f.shirts.id, 2).expect(201);
    const { id } = document.body as { id: string };
    await recordRefund(f, id, '20').expect(409);
    await complete(f, id).expect(200);
    await recordRefund(
      f,
      id,
      '20',
      randomUUID(),
      foreign.paymentMethodId,
    ).expect(404);

    const requestId = randomUUID();
    const attempts = await Promise.all([
      recordRefund(f, id, '20', requestId),
      recordRefund(f, id, '20', requestId),
    ]);
    expect(attempts.map(({ status }) => status)).toEqual([201, 201]);
    expect(attempts[0]?.body).toEqual(attempts[1]?.body);
    expect(attempts[0]?.body).toMatchObject({
      refundedAmount: '20',
      remainingRefundAmount: '46.66',
      paymentStatus: 'paid',
      refund: { amount: '20', paymentMethodId: f.paymentMethodId },
    });
    await recordRefund(f, id, '21', requestId).expect(409);
    await recordRefund(f, id, '46.67').expect(409);
    const last = await recordRefund(f, id, '46.66').expect(201);
    expect(last.body).toMatchObject({
      refundedAmount: '66.66',
      remainingRefundAmount: '0',
      paymentStatus: 'paid',
    });
    const summary = await api().get(`${f.path}/${id}`).set(f.auth).expect(200);
    expect(summary.body).toMatchObject({
      refundAmount: '66.66',
      refundedAmount: '66.66',
      remainingRefundAmount: '0',
      refunds: [{ amount: '20' }, { amount: '46.66' }],
    });
    const list = await api().get(f.path).set(f.auth).expect(200);
    expect(list.body).toMatchObject([
      { id, refundedAmount: '66.66', remainingRefundAmount: '0' },
    ]);
    await expect(
      prisma.cashTransaction.count({
        where: {
          storeId: f.storeId,
          referenceType: 'sales_return',
          referenceId: BigInt(id),
          type: 'payment',
        },
      }),
    ).resolves.toBe(2);
  });

  it('marks the order refunded only after all collected money is repaid across completed returns', async () => {
    const f = await fixture();
    const { prisma } = database;
    const shirts = await draft(f, f.shirts.id, 3).expect(201);
    const shirtsId = (shirts.body as { id: string }).id;
    await complete(f, shirtsId).expect(200);
    const first = await recordRefund(f, shirtsId, '100').expect(201);
    expect(first.body).toMatchObject({
      remainingRefundAmount: '0',
      paymentStatus: 'paid',
    });

    const hat = await draft(f, f.hat.id, 1).expect(201);
    const hatId = (hat.body as { id: string }).id;
    await complete(f, hatId, 'The store sent the wrong product').expect(200);
    const requestId = randomUUID();
    const last = await recordRefund(f, hatId, '60', requestId).expect(201);
    expect(last.body).toMatchObject({
      remainingRefundAmount: '0',
      paymentStatus: 'refunded',
    });
    await recordRefund(f, hatId, '60', requestId).expect(
      201,
      last.body as object,
    );
    await recordRefund(f, hatId, '1').expect(409);
    await expect(
      prisma.order.findUnique({ where: { id: f.order.id } }),
    ).resolves.toMatchObject({
      status: 'completed',
      paymentStatus: 'refunded',
    });
    const payments = await prisma.payment.findMany({
      where: { storeId: f.storeId, orderId: f.order.id },
    });
    expect(payments.map(({ amount }) => amount.toString())).toEqual(['160']);
    await expect(
      prisma.cashTransaction.count({
        where: {
          storeId: f.storeId,
          type: 'payment',
          referenceType: 'sales_return',
        },
      }),
    ).resolves.toBe(2);
  });
});
