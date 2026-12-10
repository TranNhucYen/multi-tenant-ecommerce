import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma, StoreStatu } from '../generated/prisma/client';

export async function lockStoreStatus(
  tx: Prisma.TransactionClient,
  storeId: bigint,
) {
  const [store] = await tx.$queryRaw<{ status: StoreStatu }[]>`
    SELECT status::text FROM stores WHERE id = ${storeId} FOR SHARE
  `;
  if (!store) throw new NotFoundException('Store not found');
  return store.status;
}

export function assertActiveStoreStatus(status: StoreStatu) {
  if (status !== 'active') throw new ForbiddenException('Store is suspended');
}

export async function assertActiveStore(
  tx: Prisma.TransactionClient,
  storeId: bigint,
) {
  assertActiveStoreStatus(await lockStoreStatus(tx, storeId));
}

export async function lockActiveStoreForUpdate(
  tx: Prisma.TransactionClient,
  storeId: bigint,
) {
  const [store] = await tx.$queryRaw<{ status: StoreStatu }[]>`
    SELECT status::text FROM stores WHERE id = ${storeId} FOR UPDATE
  `;
  if (!store) throw new NotFoundException('Store not found');
  assertActiveStoreStatus(store.status);
}
