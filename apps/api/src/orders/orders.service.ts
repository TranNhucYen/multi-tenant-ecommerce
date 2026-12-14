import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  type Order,
  type OrderStatu,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { readReturnInspection } from '../shipping/shipment-return-inspection';
import { RETURN_INSPECTION_PREFIX } from '../shipping/shipping.constants';
import {
  assertActivePaymentMethod,
  listActivePaymentMethods,
} from '../stores/assert-active-payment-method';
import {
  assertActiveStore,
  assertActiveStoreStatus,
  lockStoreStatus,
} from '../stores/assert-active-store';
import type {
  AddCartItemDto,
  CancelOrderDto,
  CheckoutCartDto,
  CreateManualOrderDto,
  CreatePosOrderDto,
  QuotePosOrderDto,
  RecordCancellationRefundDto,
  UpdateOrderStatusDto,
} from './dto/order.dto';
import {
  getCartLines,
  loadSellingUnits,
  lockCustomer,
  maxOrderLines,
  readCart,
} from './order-cart';
import {
  cancelOrderPromotions,
  priceOrder,
  redeemOrderPromotions,
} from '../promotions/order-promotions';
import {
  assertStock,
  deductOrderStock,
  groupBaseQuantities,
  lockStock,
  restoreOrderStock,
} from './order-stock';
import {
  writeOrderPayment,
  writePaymentStatus,
  writeSalesInvoice,
} from './order-finance';
import { assertOrderLock, writeOrderStatus } from './order-state';

const detailInclude = {
  orderItems: { orderBy: { id: 'asc' } },
  orderStatusLogs: { orderBy: { id: 'asc' } },
  promotionRedemptions: { orderBy: { id: 'asc' } },
  payments: { orderBy: { id: 'asc' } },
  salesInvoices: true,
} satisfies Prisma.OrderInclude;

type OrderDetail = Prisma.OrderGetPayload<{ include: typeof detailInclude }>;
type CreateOrder =
  | {
      channel: 'online';
      customerId: bigint;
      actorId: null;
      data: CheckoutCartDto;
    }
  | { channel: 'manual'; actorId: bigint; data: CreateManualOrderDto }
  | { channel: 'pos'; actorId: bigint; data: CreatePosOrderDto };

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: bigint, beforeId?: bigint) {
    const rows = await this.prisma.order.findMany({
      where: {
        storeId,
        id: beforeId === undefined ? undefined : { lt: beforeId },
      },
      orderBy: { id: 'desc' },
      take: 51,
    });
    const orders = rows.slice(0, 50);
    return {
      orders: orders.map(toOrderResponse),
      nextBeforeId: rows[50] ? orders[49]!.id.toString() : null,
    };
  }

  async get(storeId: bigint, orderId: bigint) {
    return toOrderDetail(await getOrder(this.prisma, storeId, orderId));
  }

  listPosPaymentMethods(storeId: bigint) {
    return listActivePaymentMethods(this.prisma, storeId);
  }

  async quotePos(storeId: bigint, data: QuotePosOrderDto) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const { currencyCode } = await getSettings(tx, storeId);
      const items = await loadSellingUnits(
        tx,
        storeId,
        data.items.map(({ variantUnitId, quantity }) => ({
          variantUnitId: BigInt(variantUnitId),
          quantity,
        })),
        false,
      );
      const quantities = getOrderQuantities(items);
      const levels = await tx.inventoryLevel.findMany({
        where: { storeId, variantId: { in: [...quantities.keys()] } },
        select: { variantId: true, quantity: true },
      });
      assertStock(
        quantities,
        new Map(levels.map(({ variantId, quantity }) => [variantId, quantity])),
      );
      const pricing = await priceOrderItems(
        tx,
        storeId,
        data.codes,
        items,
        currencyCode,
      );
      return {
        subtotal: pricing.subtotal.toString(),
        discountAmount: pricing.subtotal.sub(pricing.merchandiseTotal).toString(),
        totalAmount: pricing.merchandiseTotal.toString(),
        currencyCode,
      };
    });
  }

  async findCustomers(storeId: bigint, search?: string) {
    const contains = search?.replace(/[\\%_]/g, '\\$&');
    const customers = await this.prisma.customer.findMany({
      where: {
        storeId,
        status: 'active',
        ...(contains
          ? {
              OR: [
                { fullName: { contains, mode: 'insensitive' } },
                { email: { contains, mode: 'insensitive' } },
                { phone: { contains } },
              ],
            }
          : { isDefault: true }),
      },
      orderBy: [{ isDefault: 'desc' }, { fullName: 'asc' }, { id: 'asc' }],
      select: { id: true, fullName: true, email: true, phone: true },
      take: 20,
    });
    return customers.map((customer) => ({
      ...customer,
      id: customer.id.toString(),
    }));
  }

  async getCart(storeId: bigint, customerId: bigint) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      await lockCustomer(tx, storeId, customerId);
      const { lines } = await getCartLines(tx, storeId, customerId);
      return readCart(tx, storeId, lines);
    });
  }

  async addCartItem(storeId: bigint, customerId: bigint, data: AddCartItemDto) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      await lockCustomer(tx, storeId, customerId);
      const { cartId, lines } = await getCartLines(tx, storeId, customerId);
      const variantUnitId = BigInt(data.variantUnitId);
      const existing = lines.find(
        (line) => line.variantUnitId === variantUnitId,
      );
      const quantity = (existing?.quantity ?? 0) + data.quantity;
      const nextLines = [
        ...lines.filter((line) => line.variantUnitId !== variantUnitId),
        { variantUnitId, quantity },
      ];
      if (nextLines.length > maxOrderLines)
        throw new ConflictException('Cart has too many items');
      const cartItems = await readCart(tx, storeId, nextLines);
      if (
        !cartItems.find((line) => line.variantUnitId === data.variantUnitId)
          ?.available
      ) {
        throw new ConflictException(
          'The requested cart quantity is unavailable',
        );
      }
      const id =
        cartId ??
        (
          await tx.cart.create({
            data: { storeId, customerId },
            select: { id: true },
          })
        ).id;
      await tx.cartItem.upsert({
        where: { cartId_variantUnitId: { cartId: id, variantUnitId } },
        create: { cartId: id, storeId, variantUnitId, quantity },
        update: { quantity, updatedAt: new Date() },
      });
      return cartItems;
    });
  }

  async removeCartItem(
    storeId: bigint,
    customerId: bigint,
    variantUnitId: bigint,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      await lockCustomer(tx, storeId, customerId);
      await tx.cartItem.deleteMany({
        where: { storeId, variantUnitId, carts: { customerId, storeId } },
      });
    });
  }

  async create(storeId: bigint, input: CreateOrder) {
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        const { data, actorId, channel } = input;
        // Serializes retries even if the cart was consumed or the code prefix changed.
        const requestKey = `order:${storeId}:${data.requestId}`;
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${requestKey}, 0))`;
        const suffix = `-${data.requestId}`;
        const existing = await tx.order.findFirst({
          where: { storeId, code: { endsWith: suffix } },
          include: detailInclude,
        });
        const customerId = await resolveCustomerId(tx, storeId, input);
        if (existing) {
          if (
            existing.channel !== channel ||
            existing.customerId !== customerId
          ) {
            throw new ConflictException(
              'Request ID already belongs to another order',
            );
          }
          return toOrderDetail(existing);
        }

        const customer = await lockCustomer(tx, storeId, customerId);
        const settings = await getSettings(tx, storeId);
        const cart =
          channel === 'online'
            ? await getCartLines(tx, storeId, customerId)
            : undefined;
        const lines =
          channel === 'online'
            ? cart!.lines
            : input.data.items.map((item) => ({
                variantUnitId: BigInt(item.variantUnitId),
                quantity: item.quantity,
              }));
        if (lines.length === 0 || lines.length > maxOrderLines) {
          throw new BadRequestException(
            'Order must contain between 1 and 100 items',
          );
        }

        const ids = lines.map(({ variantUnitId }) => variantUnitId);
        const units = await tx.variantUnit.findMany({
          where: { storeId, id: { in: ids } },
          select: { variantId: true },
        });
        const levels = await lockStock(tx, storeId, [
          ...new Set(units.map(({ variantId }) => variantId)),
        ]);
        const items = await loadSellingUnits(
          tx,
          storeId,
          lines,
          channel === 'online',
        );
        const quantities = getOrderQuantities(items);
        assertStock(quantities, levels);

        const pricing = await priceOrderItems(
          tx,
          storeId,
          data.codes,
          items,
          settings.currencyCode,
        );
        const shippingFee = new Prisma.Decimal(data.shippingFee);
        const deliveryAddress =
          input.channel === 'manual' ? input.data.deliveryAddress : undefined;
        if (
          !settings.shippingEnabled &&
          (shippingFee.gt(0) || data.addressId || deliveryAddress)
        ) {
          throw new BadRequestException('Shipping is disabled for this store');
        }
        if (shippingFee.gt(0) && !data.addressId && !deliveryAddress)
          throw new BadRequestException('Shipping requires an address');
        const address = data.addressId
          ? await tx.customerAddress.findFirst({
              where: { id: BigInt(data.addressId), storeId, customerId },
            })
          : null;
        if (data.addressId && !address)
          throw new NotFoundException(
            'Customer address not found in this store',
          );
        const totalAmount = pricing.merchandiseTotal.add(shippingFee);
        if (
          input.channel === 'pos' &&
          input.data.expectedTotal !== undefined &&
          !totalAmount.eq(input.data.expectedTotal)
        ) {
          throw new ConflictException('POS order total changed');
        }
        const status: OrderStatu =
          channel === 'pos' || (channel === 'manual' && input.data.completed)
            ? 'completed'
            : settings.onlineRequiresConfirmation
              ? 'pending'
              : 'confirmed';

        const order = await tx.order.create({
          data: {
            storeId,
            code: settings.orderCodePrefix + suffix,
            customerId,
            createdBy: actorId,
            channel,
            status,
            subtotal: pricing.subtotal,
            discountAmount: pricing.orderDiscountAmount,
            shippingFee,
            totalAmount,
            receiverName:
              deliveryAddress?.receiverName ??
              address?.receiverName ??
              customer.full_name,
            receiverPhone:
              deliveryAddress?.receiverPhone ??
              address?.receiverPhone ??
              customer.phone,
            shippingAddress: address
              ? [
                  address.addressLine,
                  address.ward,
                  address.district,
                  address.province,
                ].join(', ')
              : (deliveryAddress?.address ?? null),
            note: data.note,
            orderItems: {
              create: items.map(
                (
                  { unit, variant, product, quantity, baseQuantity },
                  index,
                ) => ({
                  variantId: variant.id,
                  productName: product.name,
                  variantName: variant.name,
                  sku: variant.sku,
                  unitName: unit.units.name,
                  conversionRate: unit.conversionRate,
                  quantity,
                  baseQuantity,
                  unitPrice: unit.price,
                  unitCost: variant.costPrice.mul(unit.conversionRate),
                  discountAmount: pricing.lines[index]!.discountAmount,
                  lineTotal: pricing.lines[index]!.lineTotal,
                }),
              ),
            },
            orderStatusLogs: { create: { status, createdBy: actorId } },
          },
        });
        if (status !== 'pending' || settings.deductStockAt === 'created') {
          await deductOrderStock(tx, order, actorId, quantities, levels);
        }
        await redeemOrderPromotions(tx, order, pricing.redemptions);
        if (channel === 'pos') {
          await recordPosPayments(
            tx,
            order,
            input.actorId,
            input.data.payments,
          );
          if (input.data.issueInvoice)
            await writeSalesInvoice(
              tx,
              order,
              `${settings.invoiceCodePrefix}-${data.requestId}`,
            );
        }
        if (cart?.cartId !== undefined) {
          await tx.cartItem.deleteMany({
            where: { storeId, cartId: cart.cartId },
          });
        }
        return toOrderDetail(await getOrder(tx, storeId, order.id));
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async updateStatus(
    storeId: bigint,
    orderId: bigint,
    actorId: bigint,
    data: UpdateOrderStatusDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const storeStatus = await lockStoreStatus(tx, storeId);
      const order = await lockOrder(tx, storeId, orderId);
      if (order.status === 'pending') assertActiveStoreStatus(storeStatus);
      if (order.status === data.status) return toOrderDetail(order);
      const settings = await getSettings(tx, storeId);
      const next = nextOrderStatus(order.status, settings.useProcessingStep);
      if (data.status !== next)
        throw new ConflictException('Invalid order status transition');
      if (data.status === 'confirmed' || data.status === 'completed') {
        await deductOrderStock(
          tx,
          order,
          actorId,
          groupBaseQuantities(order.orderItems),
        );
      }
      await writeOrderStatus(tx, order, actorId, data.status, data.note);
      return toOrderDetail(await getOrder(tx, storeId, orderId));
    });
  }

  async cancel(
    storeId: bigint,
    orderId: bigint,
    actorId: bigint,
    data: CancelOrderDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await lockStoreStatus(tx, storeId);
      const order = await lockOrder(tx, storeId, orderId);
      if (order.status === 'cancelled' && !data.stockRecovered)
        return toOrderDetail(order);
      if (order.status === 'completed' && order.channel !== 'pos') {
        throw new ConflictException(
          'Completed orders must use the sales return workflow',
        );
      }
      const shipments = await tx.shipment.findMany({
        where: { storeId, orderId },
        orderBy: { id: 'desc' },
        select: {
          id: true,
          status: true,
          shippedAt: true,
          shipmentEvents: {
            where: { status: { in: ['pending', 'picked_up', 'in_transit'] } },
            select: { status: true },
          },
        },
      });
      if (shipments.some(({ status }) => status === 'delivered')) {
        throw new ConflictException(
          'Delivered orders must use the sales return workflow',
        );
      }
      if (data.stockRecovered) {
        const latestAttempt = shipments.find(
          ({ status, shippedAt, shipmentEvents }) => {
            if (status === 'pending') return false;
            // Ignore a failed booking if its history shows the parcel was never picked up.
            return (
              status !== 'failed' ||
              shippedAt !== null ||
              shipmentEvents.length === 0 ||
              shipmentEvents.some((event) => event.status !== 'pending')
            );
          },
        );
        if (!latestAttempt) {
          await restoreOrderStock(tx, order, actorId);
        } else {
          if (
            latestAttempt.status !== 'failed' &&
            latestAttempt.status !== 'returned'
          ) {
            throw new ConflictException(
              'Confirm the shipment has returned before restoring stock',
            );
          }
          const event = await tx.shipmentEvent.findFirst({
            where: {
              storeId,
              shipmentId: latestAttempt.id,
              note: { startsWith: RETURN_INSPECTION_PREFIX },
            },
            orderBy: { id: 'desc' },
            select: { note: true },
          });
          const inspection = readReturnInspection(event?.note ?? null);
          if (!inspection)
            throw new ConflictException(
              'Record the latest shipment return inspection before restoring stock',
            );
          await restoreOrderStock(tx, order, actorId, {
            shipmentId: latestAttempt.id,
            quantities: new Map(
              inspection.items.map(({ variantId, sellableBaseQuantity }) => [
                BigInt(variantId),
                sellableBaseQuantity,
              ]),
            ),
          });
        }
      }
      if (order.status === 'cancelled') return toOrderDetail(order);
      if (order.status !== 'completed')
        await cancelOrderPromotions(tx, storeId, orderId);
      await writeOrderStatus(tx, order, actorId, 'cancelled', data.reason);
      return toOrderDetail(await getOrder(tx, storeId, orderId));
    });
  }

  async recordCancellationRefund(
    storeId: bigint,
    orderId: bigint,
    actorId: bigint,
    data: RecordCancellationRefundDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await lockStoreStatus(tx, storeId);
      const order = await lockOrder(tx, storeId, orderId);
      if (order.status !== 'cancelled')
        throw new ConflictException('Order must be cancelled first');
      const amount = new Prisma.Decimal(data.amount);
      const paymentMethodId = BigInt(data.paymentMethodId);
      const categoryId = data.categoryId ? BigInt(data.categoryId) : null;
      const marker = `Cancellation refund for order ${order.id} (${order.code}) | `;
      const requestMarker = `${marker}${data.requestId} | `;
      const note = `${requestMarker}${amount} | ${data.evidence}`;
      // The schema has no FK for a cancellation refund. Reconcile entries under the order lock.
      const refunds = await tx.cashTransaction.findMany({
        where: {
          storeId,
          type: 'payment',
          referenceType: null,
          referenceId: null,
          note: { startsWith: marker },
        },
        select: {
          note: true,
          amount: true,
          paymentMethodId: true,
          categoryId: true,
        },
      });
      const existing = refunds.find((refund) =>
        refund.note?.startsWith(requestMarker),
      );
      if (existing) {
        if (
          existing.note !== note ||
          existing.paymentMethodId !== paymentMethodId ||
          (existing.categoryId ?? null) !== categoryId
        ) {
          throw new ConflictException(
            'Request ID already belongs to a different refund',
          );
        }
        return toOrderDetail(order);
      }
      const received = order.payments.reduce(
        (sum, payment) => sum.add(payment.amount),
        new Prisma.Decimal(0),
      );
      const refunded = refunds.reduce(
        (sum, refund) => sum.add(refund.amount),
        amount,
      );
      if (refunded.gt(received))
        throw new ConflictException('Refund exceeds the amount still owed');
      await assertActivePaymentMethod(tx, storeId, paymentMethodId);
      if (categoryId !== null) {
        const category = await tx.cashCategory.findUnique({
          where: { id_storeId: { id: categoryId, storeId } },
          select: { id: true },
        });
        if (!category)
          throw new NotFoundException('Cash category not found in this store');
      }
      await tx.cashTransaction.create({
        data: {
          storeId,
          paymentMethodId,
          categoryId,
          amount,
          type: 'payment',
          note,
          createdBy: actorId,
        },
      });
      if (refunded.eq(received)) {
        await tx.order.update({
          where: { id_storeId: { id: orderId, storeId } },
          data: { paymentStatus: 'refunded', updatedAt: new Date() },
        });
      }
      return toOrderDetail(await getOrder(tx, storeId, orderId));
    });
  }
}

export function nextOrderStatus(
  status: OrderStatu,
  useProcessingStep: boolean,
): OrderStatu | undefined {
  switch (status) {
    case 'pending':
      return 'confirmed';
    case 'confirmed':
      return useProcessingStep ? 'processing' : 'completed';
    case 'processing':
      return 'completed';
    default:
      return undefined;
  }
}

async function resolveCustomerId(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  input: CreateOrder,
) {
  if (input.channel === 'online') return input.customerId;
  if (input.data.customerId) return BigInt(input.data.customerId);
  const customer = await tx.customer.findFirst({
    where: { storeId, isDefault: true },
    select: { id: true },
  });
  if (!customer)
    throw new NotFoundException('Default customer not found in this store');
  return customer.id;
}

async function getSettings(tx: Prisma.TransactionClient, storeId: bigint) {
  const settings = await tx.storeSetting.findUnique({ where: { storeId } });
  if (!settings) throw new NotFoundException('Store settings not found');
  return settings;
}

async function getOrder(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  orderId: bigint,
) {
  const order = await tx.order.findUnique({
    where: { id_storeId: { id: orderId, storeId } },
    include: detailInclude,
  });
  if (!order) throw new NotFoundException('Order not found in this store');
  return order;
}

async function lockOrder(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  orderId: bigint,
) {
  await assertOrderLock(tx, storeId, orderId);
  return getOrder(tx, storeId, orderId);
}

async function recordPosPayments(
  tx: Prisma.TransactionClient,
  order: Order,
  actorId: bigint,
  payments: CreatePosOrderDto['payments'],
) {
  const received = payments.reduce(
    (sum, payment) => sum.add(payment.amount),
    new Prisma.Decimal(0),
  );
  if (received.gt(order.totalAmount))
    throw new BadRequestException('POS payments exceed the order total');
  for (const receipt of payments) {
    await writeOrderPayment(tx, order, actorId, {
      paymentMethodId: BigInt(receipt.paymentMethodId),
      amount: receipt.amount,
    });
  }
  if (received.gt(0)) {
    await writePaymentStatus(tx, order, received);
  }
}

type SellingItems = Awaited<ReturnType<typeof loadSellingUnits>>;

function getOrderQuantities(items: SellingItems) {
  return groupBaseQuantities(
    items.map(({ variant, baseQuantity }) => ({
      variantId: variant.id,
      baseQuantity,
    })),
  );
}

function priceOrderItems(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  codes: string[],
  items: SellingItems,
  currencyCode: string,
) {
  return priceOrder(
    tx,
    storeId,
    codes,
    items.map(({ product, unit, quantity }) => ({
      productId: product.id,
      unitPrice: unit.price,
      quantity,
    })),
    currencyCode,
  );
}

function toOrderResponse(order: Order) {
  return {
    ...order,
    id: order.id.toString(),
    storeId: order.storeId.toString(),
    customerId: order.customerId.toString(),
    createdBy: order.createdBy?.toString() ?? null,
    subtotal: order.subtotal.toString(),
    discountAmount: order.discountAmount.toString(),
    totalAmount: order.totalAmount.toString(),
    shippingFee: order.shippingFee.toString(),
  };
}

function toOrderDetail({
  orderItems,
  orderStatusLogs,
  promotionRedemptions,
  payments,
  salesInvoices,
  ...order
}: OrderDetail) {
  function row<T extends { id: bigint; storeId: bigint; orderId: bigint }>(
    record: T,
  ) {
    return {
      ...record,
      id: record.id.toString(),
      storeId: record.storeId.toString(),
      orderId: record.orderId.toString(),
    };
  }
  return {
    ...toOrderResponse(order),
    orderItems: orderItems.map((item) => ({
      ...row(item),
      variantId: item.variantId.toString(),
      unitPrice: item.unitPrice.toString(),
      unitCost: item.unitCost.toString(),
      discountAmount: item.discountAmount.toString(),
      lineTotal: item.lineTotal.toString(),
    })),
    orderStatusLogs: orderStatusLogs.map((log) => ({
      ...row(log),
      createdBy: log.createdBy?.toString() ?? null,
    })),
    promotionRedemptions: promotionRedemptions.map((redemption) => ({
      ...row(redemption),
      promotionId: redemption.promotionId.toString(),
      customerId: redemption.customerId.toString(),
      promotionCodeId: redemption.promotionCodeId?.toString() ?? null,
      discountAmount: redemption.discountAmount.toString(),
    })),
    payments: payments.map((payment) => ({
      ...row(payment),
      paymentMethodId: payment.paymentMethodId.toString(),
      amount: payment.amount.toString(),
    })),
    salesInvoices: salesInvoices.map((invoice) => ({
      ...row(invoice),
      totalAmount: invoice.totalAmount.toString(),
    })),
  };
}
