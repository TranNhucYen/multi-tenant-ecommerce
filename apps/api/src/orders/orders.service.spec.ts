import { describe, expect, it, jest } from '@jest/globals';
import { Prisma } from '../generated/prisma/client';
import type { OrdersService as ServiceType } from './orders.service';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

const { OrdersService } = jest.requireActual<{
  OrdersService: typeof ServiceType;
}>('./orders.service');
const money = (value: number) => new Prisma.Decimal(value);

function setup(status = 'pending', alreadyDeducted = false) {
  const order = {
    id: 2n,
    storeId: 1n,
    customerId: 3n,
    code: 'DH-2',
    status,
    channel: 'manual',
    subtotal: money(100),
    discountAmount: money(0),
    totalAmount: money(100),
    shippingFee: money(0),
    paymentStatus: 'paid',
    orderItems: [
      {
        id: 11n,
        storeId: 1n,
        orderId: 2n,
        variantId: 7n,
        baseQuantity: 12,
        unitPrice: money(100),
        unitCost: money(50),
        discountAmount: money(0),
        lineTotal: money(100),
      },
      {
        id: 12n,
        storeId: 1n,
        orderId: 2n,
        variantId: 7n,
        baseQuantity: 2,
        unitPrice: money(0),
        unitCost: money(0),
        discountAmount: money(0),
        lineTotal: money(0),
      },
    ],
    orderStatusLogs: [],
    promotionRedemptions: [],
    salesInvoices: [],
    payments: [
      {
        id: 51n,
        storeId: 1n,
        orderId: 2n,
        paymentMethodId: 3n,
        amount: money(100),
      },
    ],
  };
  const tx = {
    $queryRaw: jest
      .fn<(...args: unknown[]) => Promise<unknown[]>>()
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([{ id: 2n }])
      .mockResolvedValue([{ variant_id: 7n, quantity: 14, at: new Date(0) }]),
    order: {
      findUnique: jest.fn().mockImplementation(() => order),
      update: jest
        .fn<(args: Prisma.OrderUpdateArgs) => void>()
        .mockImplementation(({ data }) => {
          if (typeof data.status === 'string') order.status = data.status;
          if (typeof data.paymentStatus === 'string')
            order.paymentStatus = data.paymentStatus;
        }),
    },
    storeSetting: {
      findUnique: jest.fn().mockReturnValue({ useProcessingStep: false }),
    },
    stockMovement: {
      findMany: jest
        .fn()
        .mockReturnValue(alreadyDeducted ? [{ variantId: 7n }] : []),
      create: jest.fn(),
    },
    inventoryLevel: { update: jest.fn() },
    shipment: { findMany: jest.fn().mockReturnValue([]) },
    promotionRedemption: {
      updateManyAndReturn: jest
        .fn()
        .mockReturnValue([{ promotionCodeId: 15n }]),
    },
    promotionCode: { updateMany: jest.fn().mockReturnValue({ count: 1 }) },
    cashTransaction: {
      findMany: jest.fn().mockReturnValue([]),
      create: jest.fn(),
    },
  };
  const service = new OrdersService({
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
  } as never);
  return { service, tx };
}

describe('OrdersService', () => {
  it('deducts once per variant in base units when confirming a pending order', async () => {
    const { service, tx } = setup();
    await expect(
      service.updateStatus(1n, 2n, 9n, { status: 'confirmed' }),
    ).resolves.toMatchObject({ status: 'confirmed' });
    expect(tx.stockMovement.create).toHaveBeenCalledTimes(1);
    expect(tx.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        variantId: 7n,
        type: 'sale_out',
        quantityChange: -14,
        quantityAfter: 0,
      }),
    });
    expect(tx.order.update).toHaveBeenCalledWith({
      where: { id_storeId: { id: 2n, storeId: 1n } },
      data: expect.objectContaining({
        orderStatusLogs: {
          create: { status: 'confirmed', createdBy: 9n, note: undefined },
        },
      }),
    });
  });

  it('blocks confirmation on insufficient stock before writing a status', async () => {
    const { service, tx } = setup();
    tx.$queryRaw.mockResolvedValue([{ variant_id: 7n, quantity: 13 }]);
    await expect(
      service.updateStatus(1n, 2n, 9n, { status: 'confirmed' }),
    ).rejects.toMatchObject({ status: 409 });
    expect(tx.order.update).not.toHaveBeenCalled();
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });

  it('can skip processing and preserves a variant deduction already recorded', async () => {
    const { service, tx } = setup('confirmed', true);
    await expect(
      service.updateStatus(1n, 2n, 9n, { status: 'completed' }),
    ).resolves.toMatchObject({ status: 'completed' });
    expect(tx.inventoryLevel.update).not.toHaveBeenCalled();
  });

  it('cancels and restores the coupon count while a shipment is still in transit', async () => {
    const { service, tx } = setup('confirmed');
    tx.shipment.findMany.mockReturnValue([{ status: 'in_transit' }]);
    await expect(
      service.cancel(1n, 2n, 9n, {
        reason: 'Customer requested cancellation',
        stockRecovered: false,
      }),
    ).resolves.toMatchObject({ status: 'cancelled', paymentStatus: 'paid' });
    expect(tx.inventoryLevel.update).not.toHaveBeenCalled();
    expect(tx.promotionCode.updateMany).toHaveBeenCalledWith({
      where: { id: 15n, storeId: 1n, usedCount: { gte: 1 } },
      data: { usedCount: { decrement: 1 } },
    });
  });

  it('marks a cancelled order refunded only after reconciling the full amount received', async () => {
    const { service, tx } = setup('cancelled');
    tx.$queryRaw.mockResolvedValue([{ is_active: true }]);
    tx.cashTransaction.findMany.mockReturnValue([
      { amount: money(40), note: null },
    ]);
    await expect(
      service.recordCancellationRefund(1n, 2n, 9n, {
        requestId: 'c0eaa103-cf13-4f8d-871a-111427c6d780',
        paymentMethodId: '3',
        amount: '60',
        evidence: 'Receipt 13',
      }),
    ).resolves.toMatchObject({ paymentStatus: 'refunded' });
    expect(tx.cashTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'payment',
        amount: money(60),
        note: expect.stringContaining('Receipt 13'),
      }),
    });
  });
});
