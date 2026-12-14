import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createWithGeneratedCode, type DocumentNumbering } from '../common/document-code';
import { Prisma, type CashTransaction, type PurchaseInvoice } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertActivePaymentMethod } from '../stores/assert-active-payment-method';
import { assertActiveStore, lockStoreStatus } from '../stores/assert-active-store';
import type { CreatePurchaseInvoiceDto, RecordPurchasePaymentDto } from './dto/purchase-invoice.dto';

@Injectable()
export class PurchaseInvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: bigint, purchaseOrderId: bigint) {
    const order = await this.prisma.purchaseOrder.findUnique({
      where: { id_storeId: { id: purchaseOrderId, storeId } },
      select: { purchaseInvoices: { orderBy: { id: 'desc' } } },
    });
    if (!order) throw new NotFoundException('Purchase order not found in this store');
    return order.purchaseInvoices.map(toInvoiceResponse);
  }

  async get(storeId: bigint, invoiceId: bigint) {
    const invoice = await this.prisma.purchaseInvoice.findFirst({
      where: { id: invoiceId, storeId },
    });
    if (!invoice) throw new NotFoundException('Purchase invoice not found in this store');
    return toInvoiceResponse(invoice);
  }

  async listPayments(storeId: bigint, invoiceId: bigint) {
    await this.get(storeId, invoiceId);
    const payments = await this.prisma.cashTransaction.findMany({
      where: { storeId, type: 'payment', referenceType: 'purchase_invoice', referenceId: invoiceId },
      orderBy: { id: 'asc' },
    });
    return payments.map(toPaymentResponse);
  }

  async create(
    storeId: bigint,
    data: CreatePurchaseInvoiceDto,
    reserved?: DocumentNumbering,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const purchaseOrderId = BigInt(data.purchaseOrderId);
      const [order] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status::text FROM purchase_orders
        WHERE id = ${purchaseOrderId} AND store_id = ${storeId}
        FOR SHARE
      `;
      if (!order) throw new NotFoundException('Purchase order not found in this store');
      if (order.status !== 'ordered' && order.status !== 'received') {
        throw new ConflictException('Purchase order must be ordered or received');
      }

      // Record the supplier document amount independently of goods already received.
      const fields = {
        storeId,
        purchaseOrderId,
        supplierInvoiceNo: data.supplierInvoiceNo,
        totalAmount: new Prisma.Decimal(data.totalAmount),
        issuedAt: data.issuedAt ? new Date(data.issuedAt) : undefined,
      };
      const invoice = !reserved && data.code
        ? await tx.purchaseInvoice.create({ data: { ...fields, code: data.code } })
        : await createWithGeneratedCode(tx, 'purchase_invoices', (assigned) =>
            tx.purchaseInvoice.createManyAndReturn({
              data: { ...fields, ...assigned },
              skipDuplicates: true,
            }),
            reserved,
          );
      return toInvoiceResponse(invoice);
    }, { isolationLevel: 'ReadCommitted' });
  }

  async recordPayment(storeId: bigint, invoiceId: bigint, actorId: bigint, data: RecordPurchasePaymentDto) {
    return this.prisma.$transaction(async (tx) => {
      await lockStoreStatus(tx, storeId);
      // Serialize payments before checking the invoice balance.
      const [invoice] = await tx.$queryRaw<{
        status: string;
        paid_amount: Prisma.Decimal;
        total_amount: Prisma.Decimal;
      }[]>`
        SELECT status::text, paid_amount, total_amount FROM purchase_invoices
        WHERE id = ${invoiceId} AND store_id = ${storeId}
        FOR UPDATE
      `;
      if (!invoice) throw new NotFoundException('Purchase invoice not found in this store');
      if (invoice.status !== 'unpaid' && invoice.status !== 'partial') {
        throw new ConflictException('Purchase invoice is not payable');
      }
      // A retry with an old balance must not create another cash entry.
      if (!invoice.paid_amount.eq(data.expectedPaidAmount)) {
        throw new ConflictException('Paid amount changed. Reload the invoice before recording payment.');
      }
      const amount = new Prisma.Decimal(data.amount);
      const paidAmount = invoice.paid_amount.add(amount);
      if (paidAmount.gt(invoice.total_amount)) {
        throw new ConflictException('Payment exceeds the outstanding balance');
      }

      const paymentMethodId = BigInt(data.paymentMethodId);
      await assertActivePaymentMethod(tx, storeId, paymentMethodId);

      const payment = await tx.cashTransaction.create({
        data: {
          storeId,
          paymentMethodId,
          type: 'payment',
          amount,
          referenceType: 'purchase_invoice',
          referenceId: invoiceId,
          createdBy: actorId,
          note: data.note || null,
        },
      });
      const updated = await tx.purchaseInvoice.update({
        where: { id: invoiceId, storeId },
        data: {
          paidAmount,
          status: paidAmount.eq(invoice.total_amount) ? 'paid' : 'partial',
        },
      });
      return { invoice: toInvoiceResponse(updated), payment: toPaymentResponse(payment) };
    }, { isolationLevel: 'ReadCommitted' });
  }
}

function toInvoiceResponse(invoice: PurchaseInvoice) {
  return {
    ...invoice,
    id: invoice.id.toString(),
    storeId: invoice.storeId.toString(),
    purchaseOrderId: invoice.purchaseOrderId.toString(),
    totalAmount: invoice.totalAmount.toString(),
    paidAmount: invoice.paidAmount.toString(),
    outstandingAmount: invoice.totalAmount.sub(invoice.paidAmount).toString(),
  };
}

function toPaymentResponse(payment: CashTransaction) {
  return {
    ...payment,
    id: payment.id.toString(),
    storeId: payment.storeId.toString(),
    paymentMethodId: payment.paymentMethodId.toString(),
    referenceId: payment.referenceId?.toString() ?? null,
    categoryId: payment.categoryId?.toString() ?? null,
    createdBy: payment.createdBy?.toString() ?? null,
    amount: payment.amount.toString(),
  };
}
