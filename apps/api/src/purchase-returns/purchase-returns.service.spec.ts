import { describe, expect, it, jest } from '@jest/globals';
import { Prisma } from '../generated/prisma/client';
import type { PurchaseReturnsService as ServiceType } from './purchase-returns.service';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

const { PurchaseReturnsService } = jest.requireActual<{
  PurchaseReturnsService: typeof ServiceType;
}>('./purchase-returns.service');

const decimal = (value: string) => new Prisma.Decimal(value);
const item = { id: 6n, variantId: 9n, quantity: 2, conversionRate: 12, unitName: 'Box', unitCost: decimal('50') };
const document = {
  id: 2n,
  storeId: 1n,
  supplierId: 3n,
  createdBy: 7n,
  code: 'PR-1',
  totalAmount: decimal('100'),
  purchaseReturnItems: [item],
};

function setup(status = 'draft', refunded: string | null = null) {
  const tx = {
    $queryRaw: jest.fn<(...args: unknown[]) => Promise<unknown[]>>()
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([{ status, total_amount: document.totalAmount }])
      .mockResolvedValueOnce([{ is_active: true }]),
    supplier: {
      findUnique: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({ id: 3n }),
    },
    variantUnit: {
      findMany: jest.fn<(args: unknown) => Promise<unknown[]>>()
        .mockResolvedValue([{ id: 11n, variantId: 9n, conversionRate: 12, units: { name: 'Box' } }]),
    },
    purchaseReturn: {
      create: jest.fn<(args: Prisma.PurchaseReturnCreateArgs) => Promise<unknown>>()
        .mockResolvedValue({ ...document, status: 'draft' }),
      update: jest.fn<(args: Prisma.PurchaseReturnUpdateArgs) => Promise<unknown>>()
        .mockResolvedValue({ ...document, status: 'completed' }),
    },
    purchaseReturnItem: {
      findMany: jest.fn<(args: Prisma.PurchaseReturnItemFindManyArgs) => Promise<unknown[]>>()
        .mockResolvedValue([item]),
    },
    inventoryLevel: {
      updateManyAndReturn: jest.fn<(args: Prisma.InventoryLevelUpdateManyAndReturnArgs) => Promise<unknown[]>>()
        .mockResolvedValue([{ quantity: 6 }]),
    },
    stockMovement: { create: jest.fn<(args: Prisma.StockMovementCreateArgs) => Promise<unknown>>() },
    cashTransaction: {
      aggregate: jest.fn<(args: Prisma.CashTransactionAggregateArgs) => Promise<unknown>>()
        .mockResolvedValue({ _sum: { amount: refunded === null ? null : decimal(refunded) } }),
      create: jest.fn<(args: Prisma.CashTransactionCreateArgs) => Promise<unknown>>()
        .mockImplementation(async ({ data }) => ({ ...data, id: 12n })),
    },
  };
  const service = new PurchaseReturnsService({
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
  } as never);
  return { service, tx };
}

describe('PurchaseReturnsService', () => {
  it('records supplier prices and the unit conversion on the draft', async () => {
    const { service, tx } = setup();
    await expect(service.create(1n, 7n, {
      supplierId: '3', code: 'PR-1',
      items: [{ variantId: '9', variantUnitId: '11', quantity: 2, unitCost: '50' }],
    })).resolves.toMatchObject({ status: 'draft', totalAmount: '100' });
    expect(tx.purchaseReturn.create.mock.calls[0]?.[0].data).toMatchObject({
      storeId: 1n,
      supplierId: 3n,
      createdBy: 7n,
      totalAmount: decimal('100'),
      purchaseReturnItems: { create: [{ unitName: 'Box', conversionRate: 12, quantity: 2 }] },
    });
    expect(tx.inventoryLevel.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it('deducts base units and records the resulting stock balance', async () => {
    const { service, tx } = setup();
    tx.$queryRaw.mockReset()
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([{ status: 'draft' }])
      .mockResolvedValueOnce([{ at: new Date(0) }]);
    await expect(service.complete(1n, 2n, 8n)).resolves.toMatchObject({ status: 'completed' });
    expect(tx.purchaseReturnItem.findMany).toHaveBeenCalledWith({
      where: { storeId: 1n, purchaseReturnId: 2n }, orderBy: { variantId: 'asc' },
    });
    expect(tx.inventoryLevel.updateManyAndReturn).toHaveBeenCalledWith({
      where: { storeId: 1n, variantId: 9n, quantity: { gte: 24 } },
      data: { quantity: { decrement: 24 } },
      select: { quantity: true },
    });
    expect(tx.stockMovement.create.mock.calls[0]?.[0].data).toMatchObject({
      type: 'purchase_return_out', quantityChange: -24, quantityAfter: 6,
      referenceType: 'purchase_return', referenceId: 2n, createdBy: 8n,
    });
  });

  it('rejects completion when stock is insufficient', async () => {
    const { service, tx } = setup();
    tx.inventoryLevel.updateManyAndReturn.mockResolvedValueOnce([]);
    await expect(service.complete(1n, 2n, 8n)).rejects.toMatchObject({ status: 409 });
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
    expect(tx.purchaseReturn.update).not.toHaveBeenCalled();
  });

  it('rejects a repeated completion before changing stock', async () => {
    const { service, tx } = setup('completed');
    await expect(service.complete(1n, 2n, 8n)).rejects.toMatchObject({ status: 409 });
    expect(tx.inventoryLevel.updateManyAndReturn).not.toHaveBeenCalled();
  });

  it('records cash received against a completed return', async () => {
    const { service, tx } = setup('completed', '20');
    await expect(service.recordRefund(1n, 2n, 8n, {
      paymentMethodId: '4', expectedRefundedAmount: '20', amount: '30',
    })).resolves.toMatchObject({ refundedAmount: '50', refund: { id: '12', amount: '30' } });
    expect(tx.cashTransaction.create.mock.calls[0]?.[0].data).toMatchObject({
      storeId: 1n, paymentMethodId: 4n, type: 'receipt',
      referenceType: 'purchase_return', referenceId: 2n, createdBy: 8n,
    });
  });

  it.each([
    { expectedRefundedAmount: '0', amount: '30' },
    { expectedRefundedAmount: '20', amount: '81' },
  ])('rejects stale or excess refunds without writing to the ledger (%j)', async (data) => {
    const { service, tx } = setup('completed', '20');
    await expect(service.recordRefund(1n, 2n, 8n, {
      ...data, paymentMethodId: '4',
    })).rejects.toMatchObject({ status: 409 });
    expect(tx.cashTransaction.create).not.toHaveBeenCalled();
  });
});
