import { NotFoundException } from '@nestjs/common';
import type { Order, Prisma } from '../generated/prisma/client';
import { assertActivePaymentMethod } from '../stores/assert-active-payment-method';

type OrderReference = Pick<Order, 'id' | 'storeId' | 'totalAmount'>;

export async function assertOrderLock(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  orderId: bigint,
) {
  const [order] = await tx.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM orders WHERE id = ${orderId} AND store_id = ${storeId} FOR UPDATE
  `;
  if (!order) throw new NotFoundException('Order not found in this store');
}

export async function writeOrderPayment(
  tx: Prisma.TransactionClient,
  { id: orderId, storeId }: OrderReference,
  actorId: bigint,
  data: {
    paymentMethodId: bigint;
    amount: Prisma.Decimal | string;
    note?: string;
  },
) {
  await assertActivePaymentMethod(tx, storeId, data.paymentMethodId);
  const payment = await tx.payment.create({
    data: { ...data, orderId, storeId },
  });
  await tx.cashTransaction.create({
    data: {
      storeId,
      paymentMethodId: payment.paymentMethodId,
      type: 'receipt',
      amount: payment.amount,
      referenceType: 'order_payment',
      referenceId: payment.id,
      note: payment.note,
      createdBy: actorId,
      occurredAt: payment.paidAt,
    },
  });
  return payment;
}

export async function writePaymentStatus(
  tx: Prisma.TransactionClient,
  { id, storeId, totalAmount }: OrderReference,
  received: Prisma.Decimal,
) {
  const paymentStatus = received.isZero()
    ? 'unpaid'
    : received.eq(totalAmount)
      ? 'paid'
      : 'partial';
  await tx.order.update({
    where: { id_storeId: { id, storeId } },
    data: { paymentStatus, updatedAt: new Date() },
  });
  return paymentStatus;
}

export async function writeSalesInvoice(
  tx: Prisma.TransactionClient,
  order: OrderReference,
  code: string,
) {
  const seller = await tx.store.findUniqueOrThrow({
    where: { id: order.storeId },
    select: { name: true, address: true, phone: true, taxCode: true },
  });
  return tx.salesInvoice.create({
    data: {
      storeId: order.storeId,
      orderId: order.id,
      code,
      totalAmount: order.totalAmount,
      sellerName: seller.name,
      sellerAddress: seller.address,
      sellerPhone: seller.phone,
      sellerTaxCode: seller.taxCode,
    },
  });
}
