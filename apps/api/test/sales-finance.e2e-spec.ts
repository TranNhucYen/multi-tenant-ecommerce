import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { CashLedgerModule } from '../src/cash-ledger/cash-ledger.module';
import { OrdersModule } from '../src/orders/orders.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'sales-finance-test-key';
const permissionCodes = [
  'order:view',
  'order:create',
  'order:cancel',
  'payment:record',
  'invoice:issue',
  'cash:view',
  'cash:manage',
];

describeWithDatabase('Sales finance (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let permissionIds: bigint[];

  beforeAll(async () => {
    database = await openTestDatabase();
    await database.prisma.permission.createMany({
      data: permissionCodes.map((code) => ({ code })),
    });
    const permissions = await database.prisma.permission.findMany({
      select: { id: true },
    });
    permissionIds = permissions.map(({ id }) => id);
    const module = await Test.createTestingModule({
      imports: [
        OrdersModule,
        CashLedgerModule,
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

  async function fixture() {
    const { prisma } = database;
    const { storeId, actorId, shoppers } = await seedCheckout(prisma);
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: actorId, storeId } },
    });
    await prisma.rolePermission.createMany({
      data: permissionIds.map((permissionId) => ({ roleId, permissionId })),
    });
    const cash = await prisma.paymentMethod.create({
      data: { storeId, name: 'Cash', type: 'cash' },
    });
    const bank = await prisma.paymentMethod.create({
      data: { storeId, name: 'Bank', type: 'bank_transfer' },
    });
    const token = new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
    return {
      storeId,
      actorId,
      shoppers,
      cashId: cash.id.toString(),
      bankId: bank.id.toString(),
      storePath: `/stores/${storeId}`,
      auth: { Authorization: `Bearer ${token}` },
    };
  }

  function createOrder({
    storeId,
    shoppers,
  }: Awaited<ReturnType<typeof fixture>>) {
    return database.prisma.order.create({
      data: {
        storeId,
        customerId: shoppers[0].customerId,
        channel: 'online',
        code: randomUUID(),
        subtotal: 100_000,
        totalAmount: 100_000,
      },
    });
  }

  it('quotes a POS sale, rejects stale totals, and records the accepted sale once', async () => {
    const f = await fixture();
    const { prisma } = database;
    const { customerId, variantId, variantUnitId } = f.shoppers[0];
    await prisma.customer.update({
      where: { id: customerId },
      data: { isDefault: true },
    });
    await prisma.paymentMethod.create({
      data: { storeId: f.storeId, name: 'Inactive', type: 'cash', isActive: false },
    });
    const foreign = await fixture();
    const path = `${f.storePath}/orders/pos`;
    const items = [{ variantUnitId: variantUnitId.toString(), quantity: 2 }];
    const quote = { items, codes: ['SAVE'] };
    const getQuote = () => api().post(`${path}/quote`).set(f.auth).send(quote);
    const checkout = (data: object) => api().post(path).set(f.auth).send(data);

    const methods = await api().get(`${path}/payment-methods`).set(f.auth).expect(200);
    expect(methods.body.map(({ id }: { id: string }) => id).sort()).toEqual(
      [f.cashId, f.bankId].sort(),
    );
    await api().get(`${path}/payment-methods`).set(foreign.auth).expect(403);
    await api().post(`${path}/quote`).set(foreign.auth).send(quote).expect(403);

    await getQuote().expect(200, {
      subtotal: '200000',
      discountAmount: '10000',
      totalAmount: '190000',
      currencyCode: 'VND',
    });
    expect(await prisma.order.count({ where: { storeId: f.storeId } })).toBe(0);
    expect(await prisma.promotionRedemption.count({ where: { storeId: f.storeId } })).toBe(0);

    const payload = {
      ...quote,
      requestId: randomUUID(),
      expectedTotal: '190000',
      payments: [{ paymentMethodId: f.cashId, amount: '190000' }],
    };
    await prisma.variantUnit.update({ where: { id: variantUnitId }, data: { price: 110_000 } });
    await checkout(payload).expect(409);
    expect(await prisma.order.count({ where: { storeId: f.storeId } })).toBe(0);
    const current = await getQuote().expect(200);
    expect(current.body.totalAmount).toBe('210000');

    const accepted = {
      ...payload,
      expectedTotal: '210000',
      payments: [{ paymentMethodId: f.cashId, amount: '210000' }],
    };
    const first = await checkout(accepted).expect(201);
    const replay = await checkout(accepted).expect(201);
    expect(replay.body.id).toBe(first.body.id);
    expect(first.body).toMatchObject({ totalAmount: '210000', paymentStatus: 'paid' });
    expect(await prisma.payment.count({ where: { storeId: f.storeId } })).toBe(1);
    expect(await prisma.inventoryLevel.findUnique({
      where: { variantId, storeId: f.storeId },
    })).toMatchObject({ quantity: 8 });
  });

  it('records partial and final payments once and rejects overpayment during concurrent requests', async () => {
    const f = await fixture();
    const order = await createOrder(f);
    const path = `${f.storePath}/orders/${order.id}/payments`;
    const first = {
      requestId: randomUUID(),
      paymentMethodId: f.cashId,
      amount: '40000',
      evidence: 'Receipt 001',
    };
    const record = (payload: typeof first) =>
      api().post(path).set(f.auth).send(payload);

    const [payment, replay] = await Promise.all([record(first), record(first)]);
    expect(payment.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(payment.body).toMatchObject({
      paymentStatus: 'partial',
      payment: { amount: '40000' },
    });
    expect(replay.body).toEqual(payment.body);
    await record({ ...first, amount: '41000' }).expect(409);

    const competing = await Promise.all([
      record({
        requestId: randomUUID(),
        paymentMethodId: f.bankId,
        amount: '60000',
        evidence: 'Bank 001',
      }),
      record({
        requestId: randomUUID(),
        paymentMethodId: f.cashId,
        amount: '60000',
        evidence: 'Receipt 002',
      }),
    ]);
    expect(competing.map(({ status }) => status).sort()).toEqual([201, 409]);
    const summary = await api().get(path).set(f.auth).expect(200);
    expect(summary.body).toMatchObject({
      totalAmount: '100000',
      paidAmount: '100000',
      remainingAmount: '0',
      paymentStatus: 'paid',
    });
    const payments = await database.prisma.payment.findMany({
      where: { orderId: order.id },
    });
    const entries = await database.prisma.cashTransaction.findMany({
      where: { storeId: f.storeId },
    });
    expect(payments).toHaveLength(2);
    expect(entries).toHaveLength(2);
    for (const row of payments) {
      expect(entries).toContainEqual(
        expect.objectContaining({
          referenceType: 'order_payment',
          referenceId: row.id,
          type: 'receipt',
          amount: row.amount,
          occurredAt: row.paidAt,
        }),
      );
    }
  });

  it('issues an invoice on an unpaid order and preserves seller snapshots after voiding', async () => {
    const f = await fixture();
    const order = await createOrder(f);
    await database.prisma.store.update({
      where: { id: f.storeId },
      data: { name: 'Original seller', taxCode: '123456789' },
    });
    const path = `${f.storePath}/orders/${order.id}/invoice`;
    await api().get(path).set(f.auth).expect(404);
    const invoice = await api().post(path).set(f.auth).expect(201);
    expect(invoice.body).toMatchObject({
      code: `HD-${order.id}`,
      status: 'issued',
      sellerName: 'Original seller',
      sellerTaxCode: '123456789',
      totalAmount: '100000',
    });
    await database.prisma.store.update({
      where: { id: f.storeId },
      data: { name: 'Renamed seller' },
    });
    await api()
      .post(path)
      .set(f.auth)
      .expect(201, invoice.body as object);
    const voided = await api().post(`${path}/void`).set(f.auth).expect(200);
    expect(voided.body).toMatchObject({
      status: 'voided',
      sellerName: 'Original seller',
    });
    await api()
      .get(path)
      .set(f.auth)
      .expect(200, voided.body as object);
    await api().post(path).set(f.auth).expect(409);
    await expect(
      database.prisma.order.findUnique({ where: { id: order.id } }),
    ).resolves.toMatchObject({ paymentStatus: 'unpaid' });
  });

  it('categorizes a cancelled order refund as a manual cash payment', async () => {
    const f = await fixture();
    const order = await createOrder(f);
    const path = `${f.storePath}/orders/${order.id}`;
    await api()
      .post(`${path}/payments`)
      .set(f.auth)
      .send({
        requestId: randomUUID(),
        paymentMethodId: f.cashId,
        amount: '40000',
        evidence: 'Receipt 001',
      })
      .expect(201);
    await api()
      .post(`${path}/cancel`)
      .set(f.auth)
      .send({
        reason: 'Customer cancelled before delivery',
        stockRecovered: false,
      })
      .expect(200);
    const category = await api()
      .post(`${f.storePath}/cash-ledger/categories`)
      .set(f.auth)
      .send({ name: 'Cancellation refunds' })
      .expect(201);
    const { id: categoryId } = category.body as { id: string };
    await api()
      .post(`${path}/cancellation-refunds`)
      .set(f.auth)
      .send({
        requestId: randomUUID(),
        paymentMethodId: f.cashId,
        categoryId,
        amount: '40000',
        evidence: 'Refund transfer 001',
      })
      .expect(201);
    await expect(
      database.prisma.cashTransaction.findMany({
        where: { storeId: f.storeId, type: 'payment' },
      }),
    ).resolves.toMatchObject([
      {
        categoryId: BigInt(categoryId),
        referenceType: null,
        referenceId: null,
      },
    ]);
    await expect(
      database.prisma.salesReturn.count({
        where: { storeId: f.storeId, orderId: order.id },
      }),
    ).resolves.toBe(0);
    await expect(
      database.prisma.order.findUnique({ where: { id: order.id } }),
    ).resolves.toMatchObject({
      status: 'cancelled',
      paymentStatus: 'refunded',
    });
  });

  it('reuses finance writes for a POS sale with multiple methods', async () => {
    const f = await fixture();
    const { body } = await api()
      .post(`${f.storePath}/orders/pos`)
      .set(f.auth)
      .send({
        requestId: randomUUID(),
        customerId: f.shoppers[0].customerId.toString(),
        items: [
          {
            variantUnitId: f.shoppers[0].variantUnitId.toString(),
            quantity: 1,
          },
        ],
        payments: [
          { paymentMethodId: f.cashId, amount: '25000' },
          { paymentMethodId: f.bankId, amount: '75000' },
        ],
        issueInvoice: true,
      })
      .expect(201);
    expect(body).toMatchObject({
      status: 'completed',
      paymentStatus: 'paid',
      payments: [{ amount: '25000' }, { amount: '75000' }],
      salesInvoices: [{ status: 'issued', totalAmount: '100000' }],
    });
    await expect(
      database.prisma.cashTransaction.count({
        where: { storeId: f.storeId, referenceType: 'order_payment' },
      }),
    ).resolves.toBe(2);
  });

  it('keeps manual entries, reversals and paired transfers balanced without duplicating retries', async () => {
    const f = await fixture();
    const path = `${f.storePath}/cash-ledger`;
    await api().get(path).expect(401);
    const category = await api()
      .post(`${path}/categories`)
      .set(f.auth)
      .send({ name: 'Operating cash' })
      .expect(201);
    const { id: categoryId } = category.body as { id: string };
    await api()
      .patch(`${path}/categories/${categoryId}`)
      .set(f.auth)
      .send({ name: 'Daily operations' })
      .expect(200);
    const categories = await api()
      .get(`${path}/categories`)
      .set(f.auth)
      .expect(200);
    expect(categories.body).toContainEqual(
      expect.objectContaining({ id: categoryId, name: 'Daily operations' }),
    );
    const createEntry = (
      type: 'receipt' | 'payment',
      amount: string,
      note: string,
    ) =>
      api().post(`${path}/entries`).set(f.auth).send({
        requestId: randomUUID(),
        categoryId,
        paymentMethodId: f.cashId,
        type,
        amount,
        note,
      });

    await createEntry('receipt', '100000', 'Opening cash').expect(201);
    const expense = await createEntry('payment', '20000', 'Wrong entry').expect(
      201,
    );
    const { id: expenseId } = expense.body as { id: string };
    const reverse = () =>
      api()
        .post(`${path}/entries/${expenseId}/reverse`)
        .set(f.auth)
        .send({ reason: 'Entry was duplicated' });
    const [first, second] = await Promise.all([reverse(), reverse()]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(first.body).toEqual(second.body);
    expect(first.body).toMatchObject({
      type: 'receipt',
      amount: '20000',
      categoryId,
    });

    const data = {
      requestId: randomUUID(),
      fromPaymentMethodId: f.cashId,
      toPaymentMethodId: f.bankId,
      amount: '30000',
      note: 'Deposit cash',
    };
    const transfer = () =>
      api().post(`${path}/transfers`).set(f.auth).send(data);
    const result = await transfer().expect(201);
    await transfer().expect(201, result.body as object);
    const pair = result.body as {
      debit: { note: string };
      credit: { note: string };
    };
    expect(pair.debit.note).toBe(pair.credit.note);
    const bankReceipts = await api()
      .get(path)
      .set(f.auth)
      .query({ paymentMethodId: f.bankId, type: 'receipt' })
      .expect(200);
    expect(bankReceipts.body).toEqual({
      entries: [pair.credit],
      nextBeforeId: null,
    });
    const categoryPayments = await api()
      .get(path)
      .set(f.auth)
      .query({ categoryId, type: 'payment' })
      .expect(200);
    expect(categoryPayments.body).toEqual({
      entries: [expense.body],
      nextBeforeId: null,
    });
    const balances = await api()
      .get(`${path}/balances`)
      .set(f.auth)
      .expect(200);
    expect(balances.body).toEqual([
      expect.objectContaining({ paymentMethodId: f.cashId, balance: '70000' }),
      expect.objectContaining({ paymentMethodId: f.bankId, balance: '30000' }),
    ]);
    await expect(
      database.prisma.cashTransaction.count({ where: { storeId: f.storeId } }),
    ).resolves.toBe(5);
  });
});
