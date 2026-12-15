import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { cashTransferPrefix } from '../src/cash-ledger/cash-ledger.constants';
import type { OrderChannel, OrderStatu } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { ReportsModule } from '../src/reports/reports.module';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'reports-test-key';
const from = new Date('2026-04-01T00:00:00.000Z');
const to = new Date('2026-04-03T00:00:00.000Z');
const before = new Date('2026-03-31T23:59:59.000Z');

describeWithDatabase('Seller reports (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let permissionId: bigint;

  beforeAll(async () => {
    database = await openTestDatabase();
    const permission = await database.prisma.permission.create({
      data: { code: 'report:view' },
    });
    permissionId = permission.id;
    const module = await Test.createTestingModule({
      imports: [
        ReportsModule,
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

  async function fixture(canView = true) {
    const { prisma } = database;
    const {
      storeId,
      actorId,
      shoppers: [shopper],
    } = await seedCheckout(prisma);
    if (canView) {
      const { roleId } = await prisma.storeMember.findUniqueOrThrow({
        where: { userId_storeId: { userId: actorId, storeId } },
      });
      await prisma.rolePermission.create({ data: { roleId, permissionId } });
    }
    const token = new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
    return { storeId, actorId, shopper, token };
  }

  function getReport(storeId: bigint, token: string) {
    return request(app.getHttpServer())
      .get(`/stores/${storeId}/reports`)
      .auth(token, { type: 'bearer' });
  }

  function recordOrder(
    { storeId, actorId, shopper }: Awaited<ReturnType<typeof fixture>>,
    {
      code,
      channel = 'online',
      status = 'completed',
      createdAt = before,
      completedAt,
    }: {
      code: string;
      channel?: OrderChannel;
      status?: OrderStatu;
      createdAt?: Date;
      completedAt?: Date;
    },
  ) {
    return database.prisma.order.create({
      data: {
        storeId,
        customerId: shopper.customerId,
        ...(channel !== 'online' ? { createdBy: actorId } : {}),
        code,
        channel,
        status,
        createdAt,
        subtotal: '300',
        discountAmount: '40',
        shippingFee: '30',
        totalAmount: '290',
        orderItems: {
          create: [
            {
              quantity: 2,
              baseQuantity: 6,
              conversionRate: 3,
              unitCost: '40',
              lineTotal: '200',
            },
            {
              quantity: 1,
              baseQuantity: 1,
              conversionRate: 1,
              unitCost: '70',
              lineTotal: '100',
            },
          ].map((line) => ({
            ...line,
            variantId: shopper.variantId,
            productName: 'Tea',
            variantName: 'Jasmine',
            sku: 'JAS',
            unitName: 'Box',
            unitPrice: '100',
          })),
        },
        ...(completedAt && {
          orderStatusLogs: {
            create: { status: 'completed', createdAt: completedAt },
          },
        }),
      },
    });
  }

  it('reports only completed sales for the selected store and date range', async () => {
    const store = await fixture();
    const foreign = await fixture();
    await recordOrder(store, { code: 'Online in range', completedAt: from });
    await recordOrder(store, {
      code: 'POS in range',
      channel: 'pos',
      createdAt: from,
    });
    await recordOrder(store, { code: 'End excluded', completedAt: to });
    await recordOrder(store, { code: 'Before start' });
    await recordOrder(store, {
      code: 'Cancelled',
      status: 'cancelled',
      completedAt: from,
    });
    await recordOrder(store, {
      code: 'Pending',
      status: 'pending',
      createdAt: from,
    });
    await recordOrder(foreign, { code: 'Other store', completedAt: from });

    const { body } = await getReport(store.storeId, store.token)
      .query({ from: from.toISOString(), to: to.toISOString() })
      .expect(200);
    const expected = {
      orderCount: '1',
      revenue: '260',
      cost: '150',
      grossProfit: '110',
    };
    expect(body.sales).toEqual({
      orderCount: '2',
      revenue: '520',
      cost: '300',
      grossProfit: '220',
      channels: expect.arrayContaining([
        { channel: 'online', ...expected },
        { channel: 'pos', ...expected },
      ]),
    });
    expect(body.sales.channels).toHaveLength(2);
  });

  it('excludes internal transfers from cash flow and shows current supplier balances', async () => {
    const { prisma } = database;
    const { storeId, actorId, token } = await fixture();
    const cash = await prisma.paymentMethod.create({
      data: { storeId, name: 'Cash', type: 'cash' },
    });
    const bank = await prisma.paymentMethod.create({
      data: { storeId, name: 'Bank', type: 'bank_transfer' },
    });
    const category = await prisma.cashCategory.create({
      data: { storeId, name: 'Other' },
    });
    const supplier = await prisma.supplier.create({
      data: { storeId, name: 'Supplier' },
    });
    const purchase = await prisma.purchaseOrder.create({
      data: {
        storeId,
        supplierId: supplier.id,
        createdBy: actorId,
        code: 'PO',
        totalAmount: 220,
      },
    });
    const [partial] = await Promise.all([
      prisma.purchaseInvoice.create({
        data: {
          storeId,
          purchaseOrderId: purchase.id,
          code: 'IN-1',
          status: 'partial',
          totalAmount: 100,
          paidAmount: 25,
          issuedAt: before,
        },
      }),
      prisma.purchaseInvoice.create({
        data: {
          storeId,
          purchaseOrderId: purchase.id,
          code: 'IN-2',
          totalAmount: 80,
          issuedAt: from,
        },
      }),
      prisma.purchaseInvoice.create({
        data: {
          storeId,
          purchaseOrderId: purchase.id,
          code: 'IN-3',
          status: 'paid',
          totalAmount: 40,
          paidAmount: 40,
        },
      }),
    ]);
    const transferNote =
      cashTransferPrefix + 'd17f4124-a94a-4cdd-aa9e-27d7a69bd26a | Transfer';
    await prisma.cashTransaction.createMany({
      data: (
        [
          { type: 'receipt', amount: 100, categoryId: category.id },
          { type: 'payment', amount: 35, categoryId: category.id },
          {
            type: 'payment',
            amount: 25,
            referenceType: 'purchase_invoice',
            referenceId: partial.id,
          },
          { type: 'receipt', amount: 5 },
          { type: 'payment', amount: 500, note: transferNote },
          {
            type: 'receipt',
            amount: 500,
            note: transferNote,
            paymentMethodId: bank.id,
          },
          { type: 'receipt', amount: 1000, occurredAt: to },
        ] as const
      ).map((entry) => ({
        storeId,
        paymentMethodId: cash.id,
        occurredAt: from,
        ...entry,
      })),
    });

    const { body } = await getReport(storeId, token)
      .query({ from: from.toISOString(), to: to.toISOString() })
      .expect(200);
    expect(body.cash).toMatchObject({
      receipts: '105',
      payments: '60',
      net: '45',
      categories: expect.arrayContaining([
        {
          categoryId: category.id.toString(),
          category: 'Other',
          referenceType: null,
          receipts: '100',
          payments: '35',
          net: '65',
        },
        {
          categoryId: null,
          category: null,
          referenceType: 'purchase_invoice',
          receipts: '0',
          payments: '25',
          net: '-25',
        },
      ]),
    });
    expect(body.payables).toEqual({
      outstanding: '155',
      invoiceCount: '2',
      suppliers: [
        {
          supplierId: supplier.id.toString(),
          supplier: 'Supplier',
          invoiceCount: '2',
          invoiced: '180',
          paid: '25',
          outstanding: '155',
        },
      ],
    });
  });

  it('checks report permissions, tenant membership and date ordering', async () => {
    const allowed = await fixture();
    const denied = await fixture(false);
    const range = { from: from.toISOString(), to: to.toISOString() };
    await getReport(allowed.storeId, allowed.token)
      .query({ from: range.to, to: range.from })
      .expect(400);
    await getReport(denied.storeId, denied.token).query(range).expect(403);
    await getReport(denied.storeId, allowed.token).query(range).expect(403);
    await database.prisma.store.update({
      where: { id: allowed.storeId },
      data: { status: 'suspended' },
    });
    await getReport(allowed.storeId, allowed.token).query(range).expect(200);
  });
});
