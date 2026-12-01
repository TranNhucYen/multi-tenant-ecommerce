import { ConflictException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';
import type { Prisma } from '../generated/prisma/client';
import type { PurchaseOrdersService as PurchaseOrdersServiceType } from './purchase-orders.service';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

const { PurchaseOrdersService } = jest.requireActual<{
  PurchaseOrdersService: typeof PurchaseOrdersServiceType;
}>('./purchase-orders.service');

const order = {
  id: 20n,
  storeId: 2n,
  supplierId: 5n,
  code: 'PO-001',
  status: 'draft',
  totalAmount: { toString: () => '25' },
  note: null,
  createdBy: 7n,
  orderedAt: null,
  receivedAt: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  suppliers: { id: 5n, name: 'Supplier A' },
  purchaseOrderItems: [{
    id: 30n,
    variantId: 9n,
    unitName: 'Box',
    conversionRate: 12,
    quantity: 2,
    receivedQuantity: 0,
    unitCost: { toString: () => '12.5' },
    lineTotal: { toString: () => '25' },
    productVariants: { id: 9n, name: 'Coffee', sku: 'COF-01' },
  }],
};

function setup(options?: { unitFound?: boolean; memberFound?: boolean }) {
  const queryRaw = jest.fn<() => Promise<unknown>>()
    .mockResolvedValueOnce([{ status: 'active' }]);
  const createOrder = jest.fn<(
    args: Prisma.PurchaseOrderCreateArgs,
  ) => Promise<unknown>>().mockResolvedValue(order);
  const updateOrder = jest.fn<(
    args: Prisma.PurchaseOrderUpdateArgs,
  ) => Promise<unknown>>().mockResolvedValue({
    ...order,
    status: 'ordered',
    orderedAt: new Date(1),
  });
  const tx = {
    $queryRaw: queryRaw,
    storeMember: {
      findFirst: jest.fn<(args: unknown) => Promise<unknown>>()
        .mockResolvedValue(options?.memberFound === false ? null : { userId: 7n }),
    },
    supplier: {
      findFirst: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({ id: 5n }),
    },
    variantUnit: {
      findFirst: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue(
        options?.unitFound === false ? null : { conversionRate: 12, units: { name: 'Box' } },
      ),
    },
    purchaseOrder: { create: createOrder, update: updateOrder },
  };
  const prisma = {
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
  };

  return {
    service: new PurchaseOrdersService(prisma as never),
    tx,
    createOrder,
    updateOrder,
  };
}

describe('PurchaseOrdersService', () => {
  const data = {
    supplierId: '5',
    code: ' PO-001 ',
    items: [{ variantId: '9', variantUnitId: '11', quantity: 2, unitCost: '12.50' }],
  };

  it('creates a draft order with calculated line and order totals', async () => {
    const { service, tx, createOrder } = setup();

    await expect(service.create(2n, 7n, data)).resolves.toMatchObject({
      id: '20',
      storeId: '2',
      code: 'PO-001',
      status: 'draft',
      totalAmount: '25',
      supplier: { id: '5', name: 'Supplier A' },
      items: [{ variantId: '9', unitName: 'Box', conversionRate: 12, lineTotal: '25' }],
    });
    expect(tx.supplier.findFirst).toHaveBeenCalledWith({
      where: { id: 5n, storeId: 2n },
      select: { id: true },
    });
    expect(tx.variantUnit.findFirst).toHaveBeenCalledWith({
      where: { id: 11n, storeId: 2n, variantId: 9n },
      include: { units: { select: { name: true } } },
    });
    expect(createOrder).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        storeId: 2n,
        supplierId: 5n,
        code: 'PO-001',
        status: 'draft',
        createdBy: 7n,
        totalAmount: expect.anything(),
        purchaseOrderItems: { create: [expect.objectContaining({
          variantId: 9n,
          unitName: 'Box',
          conversionRate: 12,
          quantity: 2,
          unitCost: expect.anything(),
          lineTotal: expect.anything(),
        })] },
      }),
    }));
  });

  it('rejects a unit that does not belong to the variant in this store', async () => {
    const { service, createOrder } = setup({ unitFound: false });

    await expect(service.create(2n, 7n, data)).rejects.toBeInstanceOf(NotFoundException);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('requires the authenticated user to be an active member of the store', async () => {
    const { service, createOrder } = setup({ memberFound: false });

    await expect(service.create(2n, 7n, data)).rejects.toMatchObject({ status: 403 });
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('moves a draft order to ordered under a row lock', async () => {
    const { service, tx, updateOrder } = setup();
    tx.$queryRaw.mockResolvedValueOnce([{ id: 20n, status: 'draft' }]);

    await expect(service.placeOrder(2n, 20n)).resolves.toMatchObject({
      id: '20',
      status: 'ordered',
    });
    expect(updateOrder).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 20n, storeId: 2n },
      data: { status: 'ordered', orderedAt: expect.any(Date) },
    }));
  });

  it('rejects placing an order that is no longer a draft', async () => {
    const { service, tx, updateOrder } = setup();
    tx.$queryRaw.mockResolvedValueOnce([{ id: 20n, status: 'ordered' }]);

    await expect(service.placeOrder(2n, 20n)).rejects.toBeInstanceOf(ConflictException);
    expect(updateOrder).not.toHaveBeenCalled();
  });
});
