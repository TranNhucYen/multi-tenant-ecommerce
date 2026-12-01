import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { parsePositiveBigIntId } from '../authorization/pipes/positive-bigint-id.pipe';
import { PrismaService } from '../prisma/prisma.service';
import type { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';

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

@Injectable()
export class PurchaseOrdersService {
  constructor(private readonly prisma: PrismaService) {}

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

  async create(storeId: bigint, actorId: bigint, data: CreatePurchaseOrderDto) {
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

      const order = await tx.purchaseOrder.create({
        data: {
          storeId,
          supplierId,
          code: data.code.trim(),
          status: 'draft',
          totalAmount: total,
          note: data.note?.trim() || null,
          createdBy: actorId,
          purchaseOrderItems: { create: itemData },
        },
        include: purchaseOrderInclude,
      });
      return toPurchaseOrderResponse(order);
    }, { isolationLevel: 'ReadCommitted' });
  }

  async placeOrder(storeId: bigint, purchaseOrderId: bigint) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const [order] = await tx.$queryRaw<{ id: bigint; status: string }[]>`
        SELECT id, status::text FROM purchase_orders
        WHERE id = ${purchaseOrderId} AND store_id = ${storeId}
        FOR UPDATE
      `;
      if (!order) throw new NotFoundException('Purchase order not found in this store');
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
}

async function assertActiveStore(
  tx: Prisma.TransactionClient,
  storeId: bigint,
) {
  const [store] = await tx.$queryRaw<{ status: string }[]>`
    SELECT status::text FROM stores WHERE id = ${storeId} FOR SHARE
  `;
  if (!store) throw new NotFoundException('Store not found');
  if (store.status !== 'active') throw new ForbiddenException('Store is suspended');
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
