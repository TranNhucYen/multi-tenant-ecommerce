import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  type Payment,
  type SalesInvoice,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertActiveStore,
  lockStoreStatus,
} from '../stores/assert-active-store';
import type { RecordOrderPaymentDto } from './dto/sales-finance.dto';
import {
  writeOrderPayment,
  writePaymentStatus,
  writeSalesInvoice,
} from './order-finance';
import { assertOrderLock } from './order-state';

@Injectable()
export class SalesFinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async listPayments(storeId: bigint, orderId: bigint) {
    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id_storeId: { id: orderId, storeId } },
          select: {
            totalAmount: true,
            paymentStatus: true,
            status: true,
            payments: { orderBy: [{ paidAt: 'asc' }, { id: 'asc' }] },
            _count: {
              select: { salesReturns: { where: { status: 'completed' } } },
            },
          },
        });
        if (!order)
          throw new NotFoundException('Order not found in this store');
        const paidAmount = order.payments.reduce(
          (total, payment) => total.add(payment.amount),
          new Prisma.Decimal(0),
        );
        const hasRefundWorkflow =
          order.status === 'cancelled' ||
          order.paymentStatus === 'refunded' ||
          order._count.salesReturns > 0;
        return {
          totalAmount: order.totalAmount.toString(),
          paidAmount: paidAmount.toString(),
          remainingAmount: hasRefundWorkflow
            ? null
            : order.totalAmount.sub(paidAmount).toString(),
          paymentStatus: order.paymentStatus,
          payments: order.payments.map(toPaymentResponse),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async recordPayment(
    storeId: bigint,
    orderId: bigint,
    actorId: bigint,
    data: RecordOrderPaymentDto,
    shipmentId?: bigint,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        if (shipmentId === undefined) await assertActiveStore(tx, storeId);
        else await lockStoreStatus(tx, storeId);
        await assertOrderLock(tx, storeId, orderId);
        const order = await tx.order.findUniqueOrThrow({
          where: { id_storeId: { id: orderId, storeId } },
          select: {
            id: true,
            storeId: true,
            status: true,
            totalAmount: true,
            paymentStatus: true,
          },
        });
        const amount = new Prisma.Decimal(data.amount);
        const paymentMethodId = BigInt(data.paymentMethodId);
        // The order lock also serializes retries of the request identifier stored in the payment note.
        const codPrefix =
          shipmentId === undefined
            ? undefined
            : `COD settlement for shipment ${shipmentId} | `;
        const marker = codPrefix
          ? `${codPrefix}${data.requestId} | `
          : `Order payment ${data.requestId} | `;
        const note = marker + data.evidence;
        const existing = await tx.payment.findFirst({
          where: { storeId, orderId, note: { startsWith: marker } },
        });
        if (existing) {
          if (
            !existing.amount.eq(amount) ||
            existing.paymentMethodId !== paymentMethodId ||
            existing.note !== note
          ) {
            throw new ConflictException(
              'Request ID already belongs to a different payment',
            );
          }
          return {
            payment: toPaymentResponse(existing),
            paymentStatus: order.paymentStatus,
          };
        }
        if (
          order.status === 'cancelled' ||
          order.paymentStatus === 'refunded'
        ) {
          throw new ConflictException(
            'This order cannot receive another payment',
          );
        }
        const returned = await tx.salesReturn.count({
          where: { storeId, orderId, status: 'completed' },
        });
        if (returned > 0)
          throw new ConflictException(
            'Reconcile the completed return before collecting payment',
          );

        if (shipmentId !== undefined && codPrefix) {
          const shipment = await tx.shipment.findUnique({
            where: { id_storeId: { id: shipmentId, storeId }, orderId },
            select: { codAmount: true, status: true },
          });
          if (!shipment)
            throw new NotFoundException('Shipment not found for this order');
          if (shipment.status !== 'delivered' || !shipment.codAmount.gt(0)) {
            throw new ConflictException(
              'COD can only be settled for a delivered shipment with a collection amount',
            );
          }
          const priorSettlements = await tx.payment.aggregate({
            where: { storeId, orderId, note: { startsWith: codPrefix } },
            _sum: { amount: true },
          });
          if (
            amount.add(priorSettlements._sum.amount ?? 0).gt(shipment.codAmount)
          ) {
            throw new ConflictException(
              'Payment exceeds the remaining COD amount for this shipment',
            );
          }
        }

        const { _sum } = await tx.payment.aggregate({
          where: { storeId, orderId },
          _sum: { amount: true },
        });
        const received = amount.add(_sum.amount ?? 0);
        if (received.gt(order.totalAmount))
          throw new ConflictException('Payment exceeds the remaining balance');
        const payment = await writeOrderPayment(tx, order, actorId, {
          paymentMethodId,
          amount,
          note,
        });
        const paymentStatus = await writePaymentStatus(tx, order, received);
        return { payment: toPaymentResponse(payment), paymentStatus };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async getInvoice(storeId: bigint, orderId: bigint) {
    const invoice = await this.prisma.salesInvoice.findUnique({
      where: { storeId_orderId: { storeId, orderId } },
    });
    if (!invoice)
      throw new NotFoundException('Sales invoice not found for this order');
    return toInvoiceResponse(invoice);
  }

  async issueInvoice(storeId: bigint, orderId: bigint) {
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        await assertOrderLock(tx, storeId, orderId);
        const where = { storeId_orderId: { storeId, orderId } };
        const existing = await tx.salesInvoice.findUnique({ where });
        if (existing?.status === 'voided')
          throw new ConflictException(
            'This order already has a voided invoice',
          );
        if (existing) return toInvoiceResponse(existing);

        const order = await tx.order.findUniqueOrThrow({
          where: { id_storeId: { id: orderId, storeId } },
          select: { id: true, storeId: true, totalAmount: true, status: true },
        });
        if (order.status === 'cancelled')
          throw new ConflictException('A cancelled order cannot be invoiced');
        const settings = await tx.storeSetting.findUnique({
          where: { storeId },
          select: { invoiceCodePrefix: true },
        });
        if (!settings) throw new NotFoundException('Store settings not found');
        return toInvoiceResponse(
          await writeSalesInvoice(
            tx,
            order,
            `${settings.invoiceCodePrefix}-${orderId}`,
          ),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async voidInvoice(storeId: bigint, orderId: bigint) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockStoreStatus(tx, storeId);
        await assertOrderLock(tx, storeId, orderId);
        const where = { storeId_orderId: { storeId, orderId } };
        const invoice = await tx.salesInvoice.findUnique({ where });
        if (!invoice)
          throw new NotFoundException('Sales invoice not found for this order');
        if (invoice.status === 'voided') return toInvoiceResponse(invoice);
        return toInvoiceResponse(
          await tx.salesInvoice.update({
            where,
            data: { status: 'voided', updatedAt: new Date() },
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}

function toPaymentResponse(payment: Payment) {
  return {
    ...payment,
    id: payment.id.toString(),
    storeId: payment.storeId.toString(),
    orderId: payment.orderId.toString(),
    paymentMethodId: payment.paymentMethodId.toString(),
    amount: payment.amount.toString(),
  };
}

function toInvoiceResponse(invoice: SalesInvoice) {
  return {
    ...invoice,
    id: invoice.id.toString(),
    storeId: invoice.storeId.toString(),
    orderId: invoice.orderId.toString(),
    totalAmount: invoice.totalAmount.toString(),
  };
}
