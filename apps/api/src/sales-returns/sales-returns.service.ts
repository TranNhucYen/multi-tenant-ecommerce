import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  createWithGeneratedCode,
  type DocumentNumbering,
} from '../common/document-code';
import {
  Prisma,
  type CashTransaction,
  type PaymentStatu,
} from '../generated/prisma/client';
import { assertOrderLock } from '../orders/order-state';
import { groupBaseQuantities } from '../orders/order-stock';
import { lockStock, maxStock, readStockTime } from '../inventory/stock-lock';
import { PrismaService } from '../prisma/prisma.service';
import { assertActivePaymentMethod } from '../stores/assert-active-payment-method';
import { lockStoreStatus } from '../stores/assert-active-store';
import type {
  CompleteSalesReturnDto,
  CreateSalesReturnDto,
  RecordSalesReturnRefundDto,
} from './dto/sales-return.dto';
import { calculateMerchandiseRefund } from './sales-return-refund';

const returnInclude = {
  salesReturnItems: { orderBy: { orderItemId: 'asc' } },
} satisfies Prisma.SalesReturnInclude;

const orderItemSelect = {
  id: true,
  variantId: true,
  quantity: true,
  conversionRate: true,
  unitPrice: true,
  lineTotal: true,
} satisfies Prisma.OrderItemSelect;

type ReturnDetail = Prisma.SalesReturnGetPayload<{
  include: typeof returnInclude;
}>;
type ReturnLine = { orderItemId: bigint; quantity: number; restock: boolean };
type SoldLine = Prisma.OrderItemGetPayload<{ select: typeof orderItemSelect }>;

@Injectable()
export class SalesReturnsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: bigint, orderId: bigint) {
    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id_storeId: { id: orderId, storeId } },
          select: {
            salesReturns: { include: returnInclude, orderBy: { id: 'desc' } },
          },
        });
        if (!order)
          throw new NotFoundException('Order not found in this store');
        if (order.salesReturns.length === 0) return [];
        const totals = await tx.cashTransaction.groupBy({
          by: ['referenceId'],
          where: refundFilter(storeId, {
            in: order.salesReturns.map(({ id }) => id),
          }),
          _sum: { amount: true },
        });
        const refunded = new Map(
          totals.map((row) => [row.referenceId, row._sum.amount]),
        );
        return order.salesReturns.map((document) => ({
          ...toReturnResponse(document),
          ...refundSummary(
            document.refundAmount,
            refunded.get(document.id) ?? new Prisma.Decimal(0),
          ),
        }));
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async get(storeId: bigint, orderId: bigint, returnId: bigint) {
    return this.prisma.$transaction(
      async (tx) => {
        const document = await getReturn(tx, storeId, orderId, returnId);
        const entries = await tx.cashTransaction.findMany({
          where: refundFilter(storeId, returnId),
          orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
        });
        const refunded = entries.reduce(
          (sum, entry) => sum.add(entry.amount),
          new Prisma.Decimal(0),
        );
        return {
          ...toReturnResponse(document),
          ...refundSummary(document.refundAmount, refunded),
          refunds: entries.map(toRefundResponse),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async create(
    storeId: bigint,
    orderId: bigint,
    actorId: bigint,
    data: CreateSalesReturnDto,
    numbering?: DocumentNumbering,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockSalesReturnOrder(tx, storeId, orderId);
        const order = await getSoldOrder(tx, storeId, orderId);
        const reserved = await getReturnedQuantities(tx, storeId, orderId, {
          not: 'cancelled',
        });
        const items = validateItems(
          order.orderItems,
          data.items.map((item) => ({
            ...item,
            orderItemId: BigInt(item.orderItemId),
          })),
          reserved,
        );
        const fields = {
          storeId,
          orderId,
          createdBy: actorId,
          reason: data.reason,
        };
        const salesReturnItems = {
          create: items.map(({ item, sold }) => ({
            ...item,
            unitPrice: sold.unitPrice,
          })),
        };
        if (!numbering && data.code) {
          const document = await tx.salesReturn.create({
            data: { ...fields, code: data.code, salesReturnItems },
            include: returnInclude,
          });
          return toReturnResponse(document);
        }
        const draft = await createWithGeneratedCode(
          tx,
          'sales_returns',
          (numbering) =>
            tx.salesReturn.createManyAndReturn({
              data: { ...fields, ...numbering },
              skipDuplicates: true,
            }),
          numbering,
        );
        const document = await tx.salesReturn.update({
          where: { id_storeId: { id: draft.id, storeId } },
          data: { salesReturnItems },
          include: returnInclude,
        });
        return toReturnResponse(document);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async complete(
    storeId: bigint,
    orderId: bigint,
    returnId: bigint,
    actorId: bigint,
    data: CompleteSalesReturnDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockSalesReturnOrder(tx, storeId, orderId);
        const document = await getReturn(tx, storeId, orderId, returnId);
        if (document.status === 'completed') {
          if (
            data.shippingRefundReason &&
            !document.reason?.endsWith(
              shippingApprovalNote(data.shippingRefundReason),
            )
          ) {
            throw new ConflictException(
              'Shipping refund approval cannot be changed on a completed return',
            );
          }
          return toReturnResponse(document);
        }
        if (document.status !== 'draft')
          throw new ConflictException(
            'Only draft sales returns can be completed',
          );
        if (document.salesReturnItems.length === 0)
          throw new ConflictException('Sales return has no items');
        const order = await getSoldOrder(tx, storeId, orderId);
        const otherReserved = await getReturnedQuantities(
          tx,
          storeId,
          orderId,
          { not: 'cancelled' },
          returnId,
        );
        const items = validateItems(
          order.orderItems,
          document.salesReturnItems,
          otherReserved,
        );

        const completed = await getReturnedQuantities(
          tx,
          storeId,
          orderId,
          'completed',
        );
        const merchandiseRefund = calculateMerchandiseRefund(
          order.orderItems,
          order.discountAmount,
          document.salesReturnItems,
          completed,
        );
        let requestedRefund = merchandiseRefund;
        if (data.shippingRefundReason) {
          const thisReturn = new Map(
            items.map(({ item }) => [item.orderItemId, item.quantity]),
          );
          const fullReturn = order.orderItems.every(
            ({ id, quantity }) =>
              (completed.get(id) ?? 0) + (thisReturn.get(id) ?? 0) === quantity,
          );
          if (!fullReturn || !order.shippingFee.gt(0)) {
            throw new ConflictException(
              'A shipping refund requires a charged shipping fee and a full return',
            );
          }
          requestedRefund = requestedRefund.add(order.shippingFee);
        }

        const paid = await tx.payment.aggregate({
          where: { storeId, orderId },
          _sum: { amount: true },
        });
        const approved = await tx.salesReturn.aggregate({
          where: { storeId, orderId, status: 'completed' },
          _sum: { refundAmount: true },
        });
        const available = Prisma.Decimal.max(
          0,
          new Prisma.Decimal(paid._sum.amount ?? 0).sub(
            approved._sum.refundAmount ?? 0,
          ),
        );
        const refundAmount = Prisma.Decimal.min(requestedRefund, available);

        await restockItems(tx, storeId, returnId, actorId, items);
        return toReturnResponse(
          await tx.salesReturn.update({
            where: { id_storeId: { id: returnId, storeId } },
            data: {
              status: 'completed',
              refundAmount,
              updatedAt: new Date(),
              reason: data.shippingRefundReason
                ? (document.reason ?? '') +
                  shippingApprovalNote(data.shippingRefundReason)
                : undefined,
            },
            include: returnInclude,
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async cancel(storeId: bigint, orderId: bigint, returnId: bigint) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockSalesReturnOrder(tx, storeId, orderId);
        const document = await getReturn(tx, storeId, orderId, returnId);
        if (document.status === 'cancelled') return toReturnResponse(document);
        if (document.status !== 'draft')
          throw new ConflictException(
            'Only draft sales returns can be cancelled',
          );
        return toReturnResponse(
          await tx.salesReturn.update({
            where: { id_storeId: { id: returnId, storeId } },
            data: { status: 'cancelled', updatedAt: new Date() },
            include: returnInclude,
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async recordRefund(
    storeId: bigint,
    orderId: bigint,
    returnId: bigint,
    actorId: bigint,
    data: RecordSalesReturnRefundDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockSalesReturnOrder(tx, storeId, orderId);
        const document = await getReturn(tx, storeId, orderId, returnId);
        if (document.status !== 'completed') {
          throw new ConflictException(
            'Complete the sales return before recording a refund',
          );
        }
        const order = await tx.order.findUniqueOrThrow({
          where: { id_storeId: { id: orderId, storeId } },
          select: { status: true, paymentStatus: true },
        });
        const reference = refundFilter(storeId, returnId);
        const marker = `Sales return refund ${data.requestId} | `;
        const note = marker + data.evidence;
        const amount = new Prisma.Decimal(data.amount);
        const paymentMethodId = BigInt(data.paymentMethodId);
        const prior = await tx.cashTransaction.findFirst({
          where: { ...reference, note: { startsWith: marker } },
        });
        const { _sum } = await tx.cashTransaction.aggregate({
          where: reference,
          _sum: { amount: true },
        });
        const refunded = _sum.amount ?? new Prisma.Decimal(0);
        if (prior) {
          if (
            !prior.amount.eq(amount) ||
            prior.paymentMethodId !== paymentMethodId ||
            prior.note !== note
          ) {
            throw new ConflictException(
              'Request ID already belongs to a different refund',
            );
          }
          return {
            refund: toRefundResponse(prior),
            ...refundSummary(document.refundAmount, refunded),
            paymentStatus: order.paymentStatus,
          };
        }
        if (
          order.status !== 'completed' ||
          order.paymentStatus === 'refunded'
        ) {
          throw new ConflictException(
            'This order cannot record another sales return refund',
          );
        }
        const refundedAfter = refunded.add(amount);
        if (refundedAfter.gt(document.refundAmount)) {
          throw new ConflictException(
            'Refund exceeds the remaining amount for this return',
          );
        }

        const completedReturns = await tx.salesReturn.findMany({
          where: { storeId, orderId, status: 'completed' },
          select: { id: true },
        });
        const actualRefunds = await tx.cashTransaction.aggregate({
          where: refundFilter(storeId, {
            in: completedReturns.map(({ id }) => id),
          }),
          _sum: { amount: true },
        });
        const actualAfter = amount.add(actualRefunds._sum.amount ?? 0);
        const paid = await tx.payment.aggregate({
          where: { storeId, orderId },
          _sum: { amount: true },
        });
        const received = paid._sum.amount ?? new Prisma.Decimal(0);
        if (actualAfter.gt(received))
          throw new ConflictException(
            'Refund exceeds the amount collected for this order',
          );

        await assertActivePaymentMethod(tx, storeId, paymentMethodId);
        const refund = await tx.cashTransaction.create({
          data: {
            ...reference,
            paymentMethodId,
            amount,
            createdBy: actorId,
            note,
          },
        });
        let paymentStatus: PaymentStatu = order.paymentStatus;
        if (actualAfter.eq(received)) {
          paymentStatus = 'refunded';
          await tx.order.update({
            where: { id_storeId: { id: orderId, storeId } },
            data: { paymentStatus, updatedAt: new Date() },
          });
        }
        return {
          refund: toRefundResponse(refund),
          ...refundSummary(document.refundAmount, refundedAfter),
          paymentStatus,
        };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}

function refundFilter<T extends bigint | { in: bigint[] }>(
  storeId: bigint,
  referenceId: T,
) {
  return {
    storeId,
    type: 'payment',
    referenceType: 'sales_return',
    referenceId,
  } as const;
}

function refundSummary(approved: Prisma.Decimal, refunded: Prisma.Decimal) {
  return {
    refundedAmount: refunded.toString(),
    remainingRefundAmount: Prisma.Decimal.max(
      0,
      approved.sub(refunded),
    ).toString(),
  };
}

function toRefundResponse({
  id,
  paymentMethodId,
  amount,
  note,
  occurredAt,
  createdBy,
}: CashTransaction) {
  return {
    id: id.toString(),
    paymentMethodId: paymentMethodId.toString(),
    amount: amount.toString(),
    note,
    occurredAt,
    createdBy: createdBy?.toString() ?? null,
  };
}

async function lockSalesReturnOrder(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  orderId: bigint,
) {
  await lockStoreStatus(tx, storeId);
  // Draft reservations, completion and order payments share this order lock.
  await assertOrderLock(tx, storeId, orderId);
}

async function getSoldOrder(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  orderId: bigint,
) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id_storeId: { id: orderId, storeId } },
    select: {
      status: true,
      discountAmount: true,
      shippingFee: true,
      orderItems: { select: orderItemSelect },
    },
  });
  if (order.status !== 'completed')
    throw new ConflictException('Only completed sales can be returned');
  return order;
}

async function getReturn(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  orderId: bigint,
  returnId: bigint,
) {
  const document = await tx.salesReturn.findUnique({
    where: { id_storeId: { id: returnId, storeId }, orderId },
    include: returnInclude,
  });
  if (!document)
    throw new NotFoundException('Sales return not found for this order');
  return document;
}

async function getReturnedQuantities(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  orderId: bigint,
  status: NonNullable<Prisma.SalesReturnWhereInput['status']>,
  excludeId?: bigint,
) {
  const totals = await tx.salesReturnItem.groupBy({
    by: ['orderItemId'],
    where: {
      storeId,
      salesReturns: {
        orderId,
        status,
        id: excludeId === undefined ? undefined : { not: excludeId },
      },
    },
    _sum: { quantity: true },
  });
  return new Map(
    totals.map((row) => [row.orderItemId, row._sum.quantity ?? 0]),
  );
}

function validateItems(
  soldLines: SoldLine[],
  items: ReturnLine[],
  reserved: ReadonlyMap<bigint, number>,
) {
  const byId = new Map(soldLines.map((line) => [line.id, line]));
  return items.map((item) => {
    const sold = byId.get(item.orderItemId);
    if (!sold)
      throw new BadRequestException(
        'Returned item does not belong to the order',
      );
    if ((reserved.get(sold.id) ?? 0) + item.quantity > sold.quantity) {
      throw new ConflictException(
        `Return quantity exceeds the remaining sold quantity for order item ${sold.id}`,
      );
    }
    return { item, sold };
  });
}

async function restockItems(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  returnId: bigint,
  actorId: bigint,
  items: ReturnType<typeof validateItems>,
) {
  const quantities = groupBaseQuantities(
    items
      .filter(({ item }) => item.restock)
      .map(({ item, sold }) => ({
        variantId: sold.variantId,
        baseQuantity: item.quantity * sold.conversionRate,
      })),
  );
  const levels = await lockStock(tx, storeId, [...quantities.keys()]);
  if (!quantities.size) return;
  const createdAt = await readStockTime(tx);
  for (const [variantId, quantity] of quantities) {
    const quantityAfter = levels.get(variantId)! + quantity;
    if (quantityAfter > maxStock)
      throw new ConflictException(
        'Inventory quantity exceeds the supported range',
      );
    await tx.inventoryLevel.update({
      where: { variantId, storeId },
      data: { quantity: quantityAfter },
    });
    await tx.stockMovement.create({
      data: {
        storeId,
        variantId,
        quantityChange: quantity,
        quantityAfter,
        type: 'sales_return_in',
        createdAt,
        referenceType: 'sales_return',
        referenceId: returnId,
        createdBy: actorId,
      },
    });
  }
}

function shippingApprovalNote(reason: string) {
  return `\nShipping refund approved for a store error: ${reason}`;
}

function toReturnResponse({ salesReturnItems, ...document }: ReturnDetail) {
  return {
    ...document,
    id: document.id.toString(),
    storeId: document.storeId.toString(),
    orderId: document.orderId.toString(),
    createdBy: document.createdBy.toString(),
    refundAmount: document.refundAmount.toString(),
    items: salesReturnItems.map(
      ({ id, orderItemId, quantity, restock, unitPrice }) => ({
        id: id.toString(),
        orderItemId: orderItemId.toString(),
        quantity,
        restock,
        unitPrice: unitPrice.toString(),
      }),
    ),
  };
}
