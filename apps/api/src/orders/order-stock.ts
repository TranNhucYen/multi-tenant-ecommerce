import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

export const maxStock = 2_147_483_647;

export function groupBaseQuantities(
  items: readonly { variantId: bigint; baseQuantity: number }[],
) {
  const quantities = new Map<bigint, number>();
  for (const { variantId, baseQuantity } of items) {
    const quantity = (quantities.get(variantId) ?? 0) + baseQuantity;
    if (!Number.isSafeInteger(quantity) || quantity > maxStock) {
      throw new ConflictException(
        'Base quantity exceeds the supported inventory range',
      );
    }
    quantities.set(variantId, quantity);
  }
  return quantities;
}

export async function lockStock(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  ids: bigint[],
) {
  if (ids.length === 0) return new Map<bigint, number>();
  const levels = await tx.$queryRaw<{ variant_id: bigint; quantity: number }[]>`
    SELECT variant_id, quantity FROM inventory_levels
    WHERE store_id = ${storeId} AND variant_id IN (${Prisma.join(ids)})
    ORDER BY variant_id FOR UPDATE
  `;
  if (levels.length !== ids.length)
    throw new NotFoundException('Inventory level not found in this store');
  return new Map(levels.map((level) => [level.variant_id, level.quantity]));
}

export function assertStock(
  quantities: Map<bigint, number>,
  levels: Map<bigint, number>,
) {
  for (const [variantId, quantity] of quantities) {
    if ((levels.get(variantId) ?? 0) < quantity) {
      throw new ConflictException(
        `Insufficient stock for variant ${variantId}`,
      );
    }
  }
}

export async function deductOrderStock(
  tx: Prisma.TransactionClient,
  order: { id: bigint; storeId: bigint },
  actorId: bigint | null,
  quantities: Map<bigint, number>,
  lockedLevels?: Map<bigint, number>,
) {
  const movements = await tx.stockMovement.findMany({
    where: {
      storeId: order.storeId,
      referenceType: 'order',
      referenceId: order.id,
      type: 'sale_out',
    },
    select: { variantId: true },
  });
  for (const { variantId } of movements) quantities.delete(variantId);
  const levels =
    lockedLevels ??
    (await lockStock(tx, order.storeId, [...quantities.keys()]));
  assertStock(quantities, levels);
  await writeMovements(tx, order, actorId, quantities, levels, 'sale_out');
}

export async function restoreOrderStock(
  tx: Prisma.TransactionClient,
  order: { id: bigint; storeId: bigint },
  actorId: bigint,
  inspection?: { quantities: ReadonlyMap<bigint, number>; shipmentId: bigint },
) {
  const movements = await tx.stockMovement.findMany({
    where: {
      storeId: order.storeId,
      referenceType: 'order',
      referenceId: order.id,
      type: { in: ['sale_out', 'order_cancel_in'] },
    },
    select: { variantId: true, quantityChange: true, type: true },
  });
  const sold = groupBaseQuantities(
    movements
      .filter(({ type }) => type === 'sale_out')
      .map(({ variantId, quantityChange }) => ({
        variantId,
        baseQuantity: -quantityChange,
      })),
  );
  const restored = groupBaseQuantities(
    movements
      .filter(({ type }) => type === 'order_cancel_in')
      .map(({ variantId, quantityChange }) => ({
        variantId,
        baseQuantity: quantityChange,
      })),
  );
  for (const [variantId, quantity] of restored) {
    if (quantity < 0 || quantity > (sold.get(variantId) ?? 0)) {
      throw new ConflictException('Inventory movements require reconciliation');
    }
  }

  const quantities = new Map<bigint, number>();
  for (const [variantId, quantitySold] of sold) {
    const target = inspection
      ? Math.min(quantitySold, inspection.quantities.get(variantId) ?? 0)
      : quantitySold;
    const remaining = target - (restored.get(variantId) ?? 0);
    if (remaining > 0) quantities.set(variantId, remaining);
  }
  const levels = await lockStock(tx, order.storeId, [...quantities.keys()]);
  await writeMovements(
    tx,
    order,
    actorId,
    quantities,
    levels,
    'order_cancel_in',
    inspection
      ? `Inspected return for shipment ${inspection.shipmentId}`
      : undefined,
  );
}

async function writeMovements(
  tx: Prisma.TransactionClient,
  order: { id: bigint; storeId: bigint },
  actorId: bigint | null,
  quantities: Map<bigint, number>,
  levels: Map<bigint, number>,
  type: 'sale_out' | 'order_cancel_in',
  note?: string,
) {
  for (const [variantId, quantity] of quantities) {
    const quantityChange = type === 'sale_out' ? -quantity : quantity;
    const quantityAfter = levels.get(variantId)! + quantityChange;
    if (quantityAfter > maxStock)
      throw new ConflictException(
        'Inventory quantity exceeds the supported range',
      );
    await tx.inventoryLevel.update({
      where: { variantId, storeId: order.storeId },
      data: { quantity: quantityAfter },
    });
    await tx.stockMovement.create({
      data: {
        storeId: order.storeId,
        variantId,
        type,
        quantityChange,
        quantityAfter,
        referenceType: 'order',
        referenceId: order.id,
        note,
        createdBy: actorId,
      },
    });
  }
}
