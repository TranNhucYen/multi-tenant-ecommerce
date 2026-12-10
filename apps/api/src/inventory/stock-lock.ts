import { NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

export const maxStock = 2_147_483_647;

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

// Use the database clock after locking stock to timestamp changes accurately.
export async function readStockTime(tx: Prisma.TransactionClient) {
  const [row] = await tx.$queryRaw<
    { at: Date }[]
  >`SELECT clock_timestamp() AS at`;
  return row!.at;
}
