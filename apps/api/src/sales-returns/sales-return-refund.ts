import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

type SoldLine = { id: bigint; quantity: number; lineTotal: Prisma.Decimal };
type ReturnLine = { orderItemId: bigint; quantity: number };

export function calculateMerchandiseRefund(
  soldLines: SoldLine[],
  orderDiscount: Prisma.Decimal,
  returnLines: ReturnLine[],
  completedQuantities: ReadonlyMap<bigint, number>,
) {
  const lines = [...soldLines]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((line) => ({
      ...line,
      cents: toCents(line.lineTotal),
      discountCents: 0n,
    }));
  const gross = lines.reduce((total, line) => total + line.cents, 0n);
  const discount = toCents(orderDiscount);
  if (
    discount < 0n ||
    discount > gross ||
    lines.some((line) => line.cents < 0n)
  ) {
    throw new ConflictException('Order discounts require reconciliation');
  }

  if (discount > 0n) {
    let remaining = discount;
    for (const line of lines) {
      line.discountCents = (discount * line.cents) / gross;
      remaining -= line.discountCents;
    }
    // The order-item ID fixes how leftover cents are assigned for every later return.
    for (const line of lines) {
      if (remaining === 0n) break;
      if (line.discountCents < line.cents) {
        line.discountCents++;
        remaining--;
      }
    }
  }

  const byId = new Map(lines.map((line) => [line.id, line]));
  const cents = returnLines.reduce((sum, returned) => {
    const line = byId.get(returned.orderItemId);
    if (!line)
      throw new ConflictException('Returned item does not belong to the order');
    const prior = completedQuantities.get(line.id) ?? 0;
    const after = prior + returned.quantity;
    if (prior < 0 || after > line.quantity)
      throw new ConflictException(
        'Return quantity exceeds the remaining sold quantity',
      );
    const net = line.cents - line.discountCents;
    const quantity = BigInt(line.quantity);
    // The difference between cumulative amounts preserves any remainder for the final return.
    return (
      sum + (net * BigInt(after)) / quantity - (net * BigInt(prior)) / quantity
    );
  }, 0n);
  return new Prisma.Decimal(cents.toString()).div(100);
}

function toCents(amount: Prisma.Decimal) {
  return BigInt(amount.mul(100).toFixed(0));
}
