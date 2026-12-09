import { NotFoundException } from '@nestjs/common';
import type { Order, OrderStatu, Prisma } from '../generated/prisma/client';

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

export async function writeOrderStatus(
  tx: Prisma.TransactionClient,
  order: Pick<Order, 'id' | 'storeId'>,
  actorId: bigint,
  status: OrderStatu,
  note?: string,
) {
  await tx.order.update({
    where: { id_storeId: { id: order.id, storeId: order.storeId } },
    data: {
      status,
      updatedAt: new Date(),
      orderStatusLogs: { create: { status, createdBy: actorId, note } },
    },
  });
}
