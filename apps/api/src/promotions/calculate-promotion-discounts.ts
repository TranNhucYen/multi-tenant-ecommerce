import { Prisma } from '../generated/prisma/client';

type PromotionLine = {
  productId: bigint;
  unitPrice: Prisma.Decimal;
  quantity: number;
};

type DiscountRule = {
  id: bigint;
  discountType: 'percentage' | 'fixed_amount';
  discountValue: Prisma.Decimal;
  maxDiscountAmount: Prisma.Decimal | null;
  minOrderAmount: Prisma.Decimal;
} & ({ scope: 'order' } | { scope: 'product'; productIds: readonly bigint[] });

type AppliedPromotion = { promotionId: bigint; discountAmount: Prisma.Decimal };

export function calculatePromotionDiscounts(
  items: readonly PromotionLine[],
  promotions: readonly DiscountRule[],
  currencyCode: string,
) {
  if (new Set(promotions.map(({ id }) => id)).size !== promotions.length) {
    throw new Error('A promotion can only be applied once per order');
  }
  const orderPromotions = promotions.filter(({ scope }) => scope === 'order');
  if (orderPromotions.length > 1) {
    throw new Error('Only one order promotion can be applied');
  }

  const scale = currencyCode.toUpperCase() === 'VND' ? 0 : 2;
  const lines = items.map(({ productId, unitPrice, quantity }) => {
    const grossAmount = unitPrice.mul(quantity);
    return { productId, grossAmount, discountAmount: new Prisma.Decimal(0), lineTotal: grossAmount };
  });
  const discountedLines = new Set<(typeof lines)[number]>();
  const appliedPromotions: AppliedPromotion[] = [];
  for (const promotion of promotions) {
    if (promotion.scope !== 'product') continue;
    const products = new Set(promotion.productIds);
    const targets = lines.filter((line) => products.has(line.productId) && line.grossAmount.gt(0));
    const base = targets.reduce((sum, line) => sum.add(line.grossAmount), new Prisma.Decimal(0));
    const discountAmount = calculateDiscount(base, promotion, scale);
    if (discountAmount.isZero()) continue;
    if (targets.some((line) => discountedLines.has(line))) {
      throw new Error('A line cannot receive discounts from overlapping product promotions');
    }

    // Keep whole đồng on VND lines priced in whole đồng, while supporting legacy decimal prices.
    const allocationScale = targets.every((line) => line.grossAmount.isInteger()) ? scale : 2;
    const shares = allocateDiscount(discountAmount, targets.map((line) => line.grossAmount), allocationScale);
    targets.forEach((line, index) => {
      discountedLines.add(line);
      const share = shares[index]!;
      line.discountAmount = share;
      line.lineTotal = line.grossAmount.sub(share);
    });
    appliedPromotions.push({ promotionId: promotion.id, discountAmount });
  }

  const subtotal = lines.reduce((sum, line) => sum.add(line.lineTotal), new Prisma.Decimal(0));
  const orderPromotion = orderPromotions[0];
  const orderDiscountAmount = orderPromotion
    ? calculateDiscount(subtotal, orderPromotion, scale)
    : new Prisma.Decimal(0);
  if (orderPromotion && orderDiscountAmount.gt(0)) {
    appliedPromotions.push({ promotionId: orderPromotion.id, discountAmount: orderDiscountAmount });
  }

  return {
    lines,
    subtotal,
    orderDiscountAmount,
    merchandiseTotal: subtotal.sub(orderDiscountAmount),
    appliedPromotions,
  };
}

function calculateDiscount(base: Prisma.Decimal, promotion: DiscountRule, scale: number) {
  if (base.lte(0) || base.lt(promotion.minOrderAmount)) return new Prisma.Decimal(0);

  const percentage = promotion.discountType === 'percentage';
  const requested = percentage ? base.mul(promotion.discountValue).div(100) : promotion.discountValue;
  const limit = percentage && promotion.maxDiscountAmount !== null
    ? Prisma.Decimal.min(base, promotion.maxDiscountAmount)
    : base;
  return Prisma.Decimal.min(
    requested.toDecimalPlaces(scale, Prisma.Decimal.ROUND_HALF_UP),
    limit.toDecimalPlaces(scale, Prisma.Decimal.ROUND_DOWN),
  );
}

function allocateDiscount(amount: Prisma.Decimal, bases: readonly Prisma.Decimal[], scale: number) {
  const factor = 10 ** scale;
  const units = BigInt(amount.mul(factor).toFixed(0));
  const weights = bases.map((base) => BigInt(base.mul(factor).toFixed(0)));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0n);
  const shares = weights.map((weight) => units * weight / totalWeight);
  let remaining = units - shares.reduce((sum, share) => sum + share, 0n);

  // Give leftover minor units to the largest remainders, breaking ties by input order.
  const priority = weights
    .map((weight, index) => ({ index, remainder: units * weight % totalWeight }))
    .sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (const { index } of priority) {
    if (remaining === 0n) break;
    shares[index] = shares[index]! + 1n;
    remaining--;
  }
  return shares.map((share) => new Prisma.Decimal(share.toString()).div(factor));
}
