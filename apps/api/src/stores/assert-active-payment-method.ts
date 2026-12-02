import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

export async function listActivePaymentMethods(
  prisma: Pick<Prisma.TransactionClient, 'paymentMethod'>,
  storeId: bigint,
) {
  const methods = await prisma.paymentMethod.findMany({
    where: { storeId, isActive: true },
    select: { id: true, name: true, type: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  return methods.map((method) => ({ ...method, id: method.id.toString() }));
}

export async function assertActivePaymentMethod(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  paymentMethodId: bigint,
) {
  const [method] = await tx.$queryRaw<{ is_active: boolean }[]>`
    SELECT is_active FROM payment_methods
    WHERE id = ${paymentMethodId} AND store_id = ${storeId}
    FOR SHARE
  `;
  if (!method) throw new NotFoundException('Payment method not found in this store');
  if (!method.is_active) throw new ConflictException('Payment method is inactive');
}
