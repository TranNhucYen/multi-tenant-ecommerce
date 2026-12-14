import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { parsePositiveBigIntId } from '../authorization/pipes/positive-bigint-id.pipe';
import { createWithGeneratedCode, type DocumentNumbering } from '../common/document-code';
import { PrismaService } from '../prisma/prisma.service';
import { readStockTime } from '../inventory/stock-lock';
import { assertActiveStore, lockStoreStatus } from '../stores/assert-active-store';
import type { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import type { ReceivePurchaseOrderDto } from './dto/receive-purchase-order.dto';
import { isReceivingStopped, stopReceivingTag } from './purchase-order-note';

const purchaseOrderInclude = {
  suppliers: { select: { id: true, name: true } },
  purchaseOrderItems: {
    include: {
      productVariants: {
        select: { id: true, name: true, sku: true },
      },
    },
    orderBy: { id: 'asc' as const },
  },
} as const;

const POSTGRES_INT_MAX = 2_147_483_647;

@Injectable()
export class PurchaseOrdersService {
  constructor(private readonly prisma: PrismaService) { }

  async list(storeId: bigint) {
    const orders = await this.prisma.purchaseOrder.findMany({
      where: { storeId },
      include: purchaseOrderInclude,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return orders.map(toPurchaseOrderResponse);
  }

  async get(storeId: bigint, purchaseOrderId: bigint) {
    const order = await this.prisma.purchaseOrder.findFirst({
      where: { id: purchaseOrderId, storeId },
      include: purchaseOrderInclude,
    });
    if (!order) throw new NotFoundException('Purchase order not found in this store');
    return toPurchaseOrderResponse(order);
  }

  async create(
    storeId: bigint,
    actorId: bigint,
    data: CreatePurchaseOrderDto,
    reserved?: DocumentNumbering,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      await assertStoreMember(tx, storeId, actorId);

      const supplierId = parsePositiveBigIntId(data.supplierId, 'supplierId');
      const supplier = await tx.supplier.findFirst({
        where: { id: supplierId, storeId },
        select: { id: true },
      });
      if (!supplier) throw new NotFoundException('Supplier not found in this store');

      const itemData: Prisma.PurchaseOrderItemUncheckedCreateWithoutPurchaseOrdersInput[] = [];
      let total = new Prisma.Decimal(0);

      for (const item of data.items) {
        const variantId = parsePositiveBigIntId(item.variantId, 'variantId');
        const variantUnitId = parsePositiveBigIntId(item.variantUnitId, 'variantUnitId');
        const variantUnit = await tx.variantUnit.findFirst({
          where: { id: variantUnitId, storeId, variantId },
          include: { units: { select: { name: true } } },
        });
        if (!variantUnit) {
          throw new NotFoundException('Unit does not belong to the product variant in this store');
        }

        const unitCost = new Prisma.Decimal(item.unitCost);
        const lineTotal = unitCost.mul(item.quantity);
        total = total.add(lineTotal);
        itemData.push({
          variantId,
          unitName: variantUnit.units.name,
          conversionRate: variantUnit.conversionRate,
          quantity: item.quantity,
          unitCost,
          lineTotal,
        });
      }

      const fields = {
        storeId,
        supplierId,
        status: 'draft' as const,
        totalAmount: total,
        note: data.note?.trim() || null,
        createdBy: actorId,
      };
      const purchaseOrderItems = { create: itemData };
      const code = data.code?.trim();
      if (!reserved && code) {
        const order = await tx.purchaseOrder.create({
          data: { ...fields, code, purchaseOrderItems },
          include: purchaseOrderInclude,
        });
        return toPurchaseOrderResponse(order);
      }
      const draft = await createWithGeneratedCode(tx, 'purchase_orders', (numbering) =>
        tx.purchaseOrder.createManyAndReturn({
          data: { ...fields, ...numbering },
          skipDuplicates: true,
        }),
        reserved,
      );
      const order = await tx.purchaseOrder.update({
        where: { id: draft.id, storeId },
        data: { purchaseOrderItems },
        include: purchaseOrderInclude,
      });
      return toPurchaseOrderResponse(order);
    }, { isolationLevel: 'ReadCommitted' });
  }

  async placeOrder(storeId: bigint, purchaseOrderId: bigint) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const order = await lockPurchaseOrder(tx, storeId, purchaseOrderId);
      if (order.status !== 'draft') {
        throw new ConflictException('Only draft purchase orders can be placed');
      }

      const updated = await tx.purchaseOrder.update({
        where: { id: purchaseOrderId, storeId },
        data: { status: 'ordered', orderedAt: new Date() },
        include: purchaseOrderInclude,
      });
      return toPurchaseOrderResponse(updated);
    }, { isolationLevel: 'ReadCommitted' });
  }

  async receive(
    storeId: bigint,
    purchaseOrderId: bigint,
    actorId: bigint,
    data: ReceivePurchaseOrderDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await lockStoreStatus(tx, storeId);
      await assertStoreMember(tx, storeId, actorId);

      // Lock the order before checking remaining quantities so receipts cannot race.
      const order = await lockPurchaseOrder(tx, storeId, purchaseOrderId);
      if (order.status !== 'ordered') {
        throw new ConflictException('Only ordered purchase orders can receive goods');
      }
      if (isReceivingStopped(order.note)) {
        throw new ConflictException('Receiving has been stopped for this purchase order');
      }

      const orderItems = await tx.purchaseOrderItem.findMany({
        where: { purchaseOrderId, storeId },
        orderBy: { variantId: 'asc' },
      });
      const orderItemsByVariant = new Map(
        orderItems.map((item) => [item.variantId.toString(), item]),
      );
      // Validate the batch, then sort by variant ID for consistent lock order.
      const receipts = data.items.map((receipt) => {
        const item = orderItemsByVariant.get(receipt.variantId);
        if (!item) {
          throw new NotFoundException('Product variant is not part of this purchase order');
        }
        if (receipt.quantity > item.quantity - item.receivedQuantity) {
          throw new ConflictException('Received quantity cannot exceed the ordered quantity');
        }
        return { item, receivedQuantity: receipt.quantity };
      }).sort((left, right) =>
        left.item.variantId < right.item.variantId ? -1 : 1,
      );

      for (const { item, receivedQuantity } of receipts) {
        // Order progress uses purchase units. Inventory uses base units.
        const quantityChange = receivedQuantity * item.conversionRate;
        if (!Number.isSafeInteger(quantityChange) || quantityChange > POSTGRES_INT_MAX) {
          throw new ConflictException('Received base quantity exceeds the supported inventory range');
        }

        // Lock stock before reading and locking its current cost.
        const [level] = await tx.$queryRaw<{ quantity: number }[]>`
          SELECT quantity FROM inventory_levels
          WHERE store_id = ${storeId} AND variant_id = ${item.variantId}
          FOR UPDATE
        `;
        if (!level) throw new NotFoundException('Inventory level not found in this store');

        const [variant] = await tx.$queryRaw<{ cost_price: Prisma.Decimal }[]>`
          SELECT cost_price FROM product_variants
          WHERE store_id = ${storeId} AND id = ${item.variantId}
          FOR UPDATE
        `;
        if (!variant) throw new NotFoundException('Product variant not found in this store');

        const quantityAfter = level.quantity + quantityChange;
        if (!Number.isSafeInteger(quantityAfter) || quantityAfter > POSTGRES_INT_MAX) {
          throw new ConflictException('Inventory quantity exceeds the supported range');
        }

        // MAC is the combined value of old and incoming stock divided by the new base quantity.
        const newCostPrice = 
          new Prisma.Decimal(level.quantity)
          .mul(variant.cost_price)
          .add(new Prisma.Decimal(receivedQuantity).mul(item.unitCost))
          .div(quantityAfter)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        await tx.inventoryLevel.update({
          where: { variantId: item.variantId, storeId },
          data: { quantity: quantityAfter },
        });
        await tx.productVariant.update({
          where: { id_storeId: { id: item.variantId, storeId } },
          data: { costPrice: newCostPrice },
        });
        await tx.purchaseOrderItem.update({
          where: { id: item.id },
          data: { receivedQuantity: { increment: receivedQuantity } },
        });
        await tx.stockMovement.create({
          data: {
            storeId,
            variantId: item.variantId,
            type: 'purchase_in',
            createdAt: await readStockTime(tx),
            quantityChange,
            quantityAfter,
            referenceType: 'purchase_order',
            referenceId: purchaseOrderId,
            note: `Nhận hàng từ đơn nhập ${order.code}`,
            createdBy: actorId,
          },
        });
      }

      // Complete the order only when prior receipts plus this batch fill every line.
      const fullyReceived = orderItems.every((item) => {
        const receipt = receipts.find(({ item: receivedItem }) => receivedItem.id === item.id);
        return item.receivedQuantity + (receipt?.receivedQuantity ?? 0) === item.quantity;
      });
      if (fullyReceived) {
        await tx.purchaseOrder.update({
          where: { id: purchaseOrderId, storeId },
          data: { status: 'received', receivedAt: new Date() },
        });
      }

      const updatedOrder = await tx.purchaseOrder.findFirst({
        where: { id: purchaseOrderId, storeId },
        include: purchaseOrderInclude,
      });
      if (!updatedOrder) throw new NotFoundException('Purchase order not found in this store');
      return toPurchaseOrderResponse(updatedOrder);
    }, { isolationLevel: 'ReadCommitted' });
  }

  async endReceiving(
    storeId: bigint,
    purchaseOrderId: bigint,
    action: 'cancel' | 'stop-receiving',
    reason: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const locked = await lockPurchaseOrder(tx, storeId, purchaseOrderId);
      const where = { id: purchaseOrderId, storeId };
      const order = await tx.purchaseOrder.findUniqueOrThrow({
        where,
        include: purchaseOrderInclude,
      });
      const cancelling = action === 'cancel';
      const alreadyStopped = isReceivingStopped(locked.note);
      if (cancelling ? locked.status === 'cancelled' : locked.status === 'ordered' && alreadyStopped) {
        return toPurchaseOrderResponse(order);
      }

      const hasReceipts = order.purchaseOrderItems.some(({ receivedQuantity }) => receivedQuantity > 0);
      if (cancelling) {
        if ((locked.status !== 'draft' && locked.status !== 'ordered') || hasReceipts) {
          throw new ConflictException('Only purchase orders with no receipts can be cancelled');
        }
      } else if (
        locked.status !== 'ordered' ||
        !hasReceipts ||
        !order.purchaseOrderItems.some(({ receivedQuantity, quantity }) => receivedQuantity < quantity)
      ) {
        throw new ConflictException('Only partially received purchase orders can stop receiving');
      }

      const notice = cancelling ? `Hủy đơn nhập: ${reason}` : `${stopReceivingTag}\n${reason}`;
      const updated = await tx.purchaseOrder.update({
        where,
        data: {
          ...(cancelling && { status: 'cancelled' as const }),
          note: [locked.note, notice].filter(Boolean).join('\n\n'),
        },
        include: purchaseOrderInclude,
      });
      return toPurchaseOrderResponse(updated);
    }, { isolationLevel: 'ReadCommitted' });
  }
}

async function lockPurchaseOrder(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  purchaseOrderId: bigint,
) {
  const [order] = await tx.$queryRaw<{ code: string; status: string; note: string | null }[]>`
    SELECT code, status::text, note FROM purchase_orders
    WHERE id = ${purchaseOrderId} AND store_id = ${storeId}
    FOR UPDATE
  `;
  if (!order) throw new NotFoundException('Purchase order not found in this store');
  return order;
}

async function assertStoreMember(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  actorId: bigint,
) {
  const member = await tx.storeMember.findFirst({
    where: { storeId, userId: actorId, status: 'active' },
    select: { userId: true },
  });
  if (!member) throw new ForbiddenException('Active store membership required');
}

function toPurchaseOrderResponse(order: Prisma.PurchaseOrderGetPayload<{
  include: typeof purchaseOrderInclude;
}>) {
  return {
    id: order.id.toString(),
    storeId: order.storeId.toString(),
    supplier: { id: order.suppliers.id.toString(), name: order.suppliers.name },
    code: order.code,
    status: order.status,
    receivingStopped: order.status === 'ordered' && isReceivingStopped(order.note),
    totalAmount: order.totalAmount.toString(),
    note: order.note,
    createdBy: order.createdBy.toString(),
    orderedAt: order.orderedAt,
    receivedAt: order.receivedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: order.purchaseOrderItems.map((item) => ({
      id: item.id.toString(),
      variantId: item.variantId.toString(),
      variantName: item.productVariants.name,
      sku: item.productVariants.sku,
      unitName: item.unitName,
      conversionRate: item.conversionRate,
      quantity: item.quantity,
      receivedQuantity: item.receivedQuantity,
      unitCost: item.unitCost.toString(),
      lineTotal: item.lineTotal.toString(),
    })),
  };
}
