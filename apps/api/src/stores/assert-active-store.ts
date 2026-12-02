import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

export async function assertActiveStore(tx: Prisma.TransactionClient, storeId: bigint) {
  const [store] = await tx.$queryRaw<{ status: string }[]>`
    SELECT status::text FROM stores WHERE id = ${storeId} FOR SHARE
  `;
  if (!store) throw new NotFoundException('Store not found');
  if (store.status !== 'active') throw new ForbiddenException('Store is suspended');
}
