import { describe, expect, it, jest } from '@jest/globals';
import { Prisma } from '../generated/prisma/client';
import type { PurchaseInvoicesService as ServiceType } from './purchase-invoices.service';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

const { PurchaseInvoicesService } = jest.requireActual<{
  PurchaseInvoicesService: typeof ServiceType;
}>('./purchase-invoices.service');

const decimal = (value: string) => new Prisma.Decimal(value);
const input = { paymentMethodId: '31', amount: '40', expectedPaidAmount: '0' };

function setup(paid = '0') {
  const query = jest.fn<() => Promise<unknown[]>>()
    .mockResolvedValueOnce([{ status: 'active' }])
    .mockResolvedValueOnce([{
      status: paid === '0' ? 'unpaid' : 'partial',
      paid_amount: decimal(paid),
      total_amount: decimal('100'),
    }])
    .mockResolvedValueOnce([{ is_active: true }]);
  const createPayment = jest.fn<(args: Prisma.CashTransactionCreateArgs) => Promise<unknown>>()
    .mockResolvedValue({ id: 9n, storeId: 1n, paymentMethodId: 31n, amount: decimal('40') });
  const updateInvoice = jest.fn<(args: Prisma.PurchaseInvoiceUpdateArgs) => Promise<unknown>>()
    .mockImplementation(async ({ data }) => ({
      ...data,
      id: 2n,
      storeId: 1n,
      purchaseOrderId: 3n,
      totalAmount: decimal('100'),
    }));
  const createInvoice = jest.fn<(args: Prisma.PurchaseInvoiceCreateArgs) => Promise<unknown>>()
    .mockImplementation(async ({ data }) => ({
      ...data, id: 2n, paidAmount: decimal('0'), status: 'unpaid',
    }));
  const tx = {
    $queryRaw: query,
    cashTransaction: { create: createPayment },
    purchaseInvoice: { create: createInvoice, update: updateInvoice },
  };
  const service = new PurchaseInvoicesService({
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
  } as never);
  return { service, query, createPayment, updateInvoice, createInvoice };
}

describe('PurchaseInvoicesService', () => {
  it('records the supplier document amount before the goods arrive', async () => {
    const { service, query, createInvoice } = setup();
    query.mockReset()
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([{ status: 'ordered' }]);

    await expect(service.create(1n, {
      purchaseOrderId: '3',
      code: 'PI-1',
      supplierInvoiceNo: 'NCC-22',
      totalAmount: '150',
    })).resolves.toMatchObject({ status: 'unpaid', outstandingAmount: '150' });
    expect(createInvoice.mock.calls[0]?.[0].data).toMatchObject({
      storeId: 1n, purchaseOrderId: 3n, supplierInvoiceNo: 'NCC-22',
    });
  });

  it('records a cash expense and marks an invoice partially paid', async () => {
    const { service, createPayment } = setup();

    await expect(service.recordPayment(1n, 2n, 7n, input)).resolves.toMatchObject({
      invoice: { status: 'partial', paidAmount: '40', outstandingAmount: '60' },
    });
    expect(createPayment.mock.calls[0]?.[0].data).toMatchObject({
      storeId: 1n,
      paymentMethodId: 31n,
      createdBy: 7n,
      type: 'payment',
      referenceType: 'purchase_invoice',
      referenceId: 2n,
    });
  });

  it('marks the invoice paid after the final installment', async () => {
    const { service } = setup('60');

    await expect(service.recordPayment(1n, 2n, 7n, {
      ...input, expectedPaidAmount: '60',
    })).resolves.toMatchObject({
      invoice: { status: 'paid', paidAmount: '100', outstandingAmount: '0' },
    });
  });

  it.each([
    { expectedPaidAmount: '60', amount: '41' },
    { expectedPaidAmount: '0', amount: '40' },
  ])('rejects excess or stale payments without writing to the ledger (%j)', async (data) => {
    const { service, createPayment, updateInvoice } = setup('60');

    await expect(service.recordPayment(1n, 2n, 7n, {
      ...input, ...data,
    })).rejects.toMatchObject({ status: 409 });
    expect(createPayment).not.toHaveBeenCalled();
    expect(updateInvoice).not.toHaveBeenCalled();
  });

  it('rejects payment methods absent from the requested store', async () => {
    const { service, query, createPayment } = setup();
    query.mockReset()
      .mockResolvedValueOnce([{ status: 'active' }])
      .mockResolvedValueOnce([{
        status: 'unpaid', paid_amount: decimal('0'), total_amount: decimal('100'),
      }])
      .mockResolvedValueOnce([]);

    await expect(service.recordPayment(1n, 2n, 7n, input))
      .rejects.toMatchObject({ status: 404 });
    expect(createPayment).not.toHaveBeenCalled();
  });
});
