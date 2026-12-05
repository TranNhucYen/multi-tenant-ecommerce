import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { calculatePromotionDiscounts } from './calculate-promotion-discounts';

type Lines = Parameters<typeof calculatePromotionDiscounts>[0];
type Rule = Parameters<typeof calculatePromotionDiscounts>[1][number];

export async function priceOrder(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  codes: string[],
  lines: Lines,
  currencyCode: string,
) {
  const requested = [...new Set(codes)];
  if (requested.length !== codes.length)
    throw new BadRequestException('Duplicate promotion codes');
  const matchedCodes =
    requested.length === 0
      ? []
      : await tx.$queryRaw<
          { id: bigint; promotion_id: bigint; code: string }[]
        >`
    SELECT id, promotion_id, upper(code) AS code FROM promotion_codes
    WHERE store_id = ${storeId} AND upper(code) IN (${Prisma.join(requested)})
    ORDER BY id
  `;
  if (
    matchedCodes.length !== requested.length ||
    new Set(matchedCodes.map(({ code }) => code)).size !== requested.length
  ) {
    throw new BadRequestException('Invalid or ambiguous promotion code');
  }
  const codeIds = new Map(
    matchedCodes.map((code) => [code.promotion_id, code.id]),
  );
  if (codeIds.size !== matchedCodes.length) {
    throw new BadRequestException('Only one code per promotion is allowed');
  }

  const now = new Date();
  const products = [...new Set(lines.map((line) => line.productId))];
  const options = await tx.promotion.findMany({
    where: {
      storeId,
      status: 'active',
      startsAt: { lte: now },
      endsAt: { gt: now },
      OR: [
        { id: { in: [...codeIds.keys()] } },
        {
          isPublic: true,
          promotionCodes: { none: {} },
          OR: [
            { scope: 'order' },
            { promotionProducts: { some: { productId: { in: products } } } },
          ],
        },
      ],
    },
    include: { promotionProducts: { select: { productId: true } } },
    orderBy: { id: 'asc' },
  });
  if (options.length > 0) {
    const locked = await tx.$queryRaw<{ id: bigint }[]>`
      SELECT id FROM promotions
      WHERE store_id = ${storeId} AND id IN (${Prisma.join(options.map(({ id }) => id))})
        AND status = 'active' AND starts_at <= clock_timestamp() AND ends_at > clock_timestamp()
      ORDER BY id FOR SHARE
    `;
    const active = new Set(locked.map(({ id }) => id));
    const rules = options
      .filter(({ id }) => active.has(id))
      .map((option): Rule =>
        option.scope === 'order'
          ? { ...option, scope: 'order' }
          : {
              ...option,
              scope: 'product',
              productIds: option.promotionProducts.map((p) => p.productId),
            },
      );
    const selected = selectPromotions(lines, rules, codeIds, currencyCode);
    const result = calculatePromotionDiscounts(lines, selected, currencyCode);
    return {
      ...result,
      redemptions: result.appliedPromotions.map((promotion) => ({
        ...promotion,
        promotionCodeId: codeIds.get(promotion.promotionId) ?? null,
      })),
    };
  }
  if (codeIds.size > 0)
    throw new BadRequestException('Promotion is no longer active');
  return {
    ...calculatePromotionDiscounts(lines, [], currencyCode),
    redemptions: [],
  };
}

function selectPromotions(
  lines: Lines,
  rules: Rule[],
  codeIds: ReadonlyMap<bigint, bigint>,
  currencyCode: string,
) {
  const selected: Rule[] = [];
  const coveredProducts = new Set<bigint>();
  const pricedProducts = new Set(
    lines.filter((line) => line.unitPrice.gt(0)).map((line) => line.productId),
  );
  const productCandidates = rules.filter((rule) => rule.scope === 'product');
  const rankedProducts = rankPromotions(
    productCandidates,
    codeIds,
    (rule) =>
      calculatePromotionDiscounts(lines, [rule], currencyCode)
        .appliedPromotions[0]?.discountAmount,
  );
  for (const { rule } of rankedProducts) {
    const targets = rule.productIds.filter((id) => pricedProducts.has(id));
    if (targets.some((id) => coveredProducts.has(id))) continue;
    selected.push(rule);
    targets.forEach((id) => coveredProducts.add(id));
  }
  const orderCandidates = rules.filter((rule) => rule.scope === 'order');
  const explicitOrderRules = orderCandidates.filter(({ id }) =>
    codeIds.has(id),
  );
  if (explicitOrderRules.length > 1)
    throw new BadRequestException('Only one order-level code is allowed');
  const [orderPromotion] = rankPromotions(
    explicitOrderRules.length ? explicitOrderRules : orderCandidates,
    codeIds,
    (rule) =>
      calculatePromotionDiscounts(lines, [...selected, rule], currencyCode)
        .orderDiscountAmount,
  );
  if (orderPromotion) selected.push(orderPromotion.rule);
  const selectedIds = new Set(selected.map(({ id }) => id));
  if ([...codeIds.keys()].some((id) => !selectedIds.has(id))) {
    throw new BadRequestException(
      'One or more promotion codes do not apply to this order',
    );
  }
  return selected;
}

function rankPromotions<T extends Rule>(
  rules: T[],
  codeIds: ReadonlyMap<bigint, bigint>,
  getDiscount: (rule: T) => Prisma.Decimal | undefined,
) {
  return rules
    .flatMap((rule) => {
      const discount = getDiscount(rule);
      return discount?.gt(0) ? [{ rule, discount }] : [];
    })
    .sort(
      (a, b) =>
        Number(codeIds.has(b.rule.id)) - Number(codeIds.has(a.rule.id)) ||
        a.discount.cmp(b.discount) ||
        (a.rule.id < b.rule.id ? -1 : 1),
    );
}

export async function redeemOrderPromotions(
  tx: Prisma.TransactionClient,
  order: { id: bigint; storeId: bigint; customerId: bigint },
  redemptions: Awaited<ReturnType<typeof priceOrder>>['redemptions'],
) {
  const { id: orderId, storeId, customerId } = order;
  const codeIds = redemptions.flatMap(({ promotionCodeId }) =>
    promotionCodeId === null ? [] : [promotionCodeId],
  );
  if (codeIds.length > 0) {
    await tx.$queryRaw`
      SELECT id FROM promotion_codes WHERE store_id = ${storeId} AND id IN (${Prisma.join(codeIds)})
      ORDER BY id FOR UPDATE
    `;
  }
  for (const redemption of redemptions) {
    const { promotionCodeId, promotionId } = redemption;
    if (promotionCodeId !== null) {
      const updated = await tx.$executeRaw`
        UPDATE promotion_codes AS code SET used_count = used_count + 1, updated_at = now()
        WHERE id = ${promotionCodeId} AND store_id = ${storeId} AND promotion_id = ${promotionId}
          AND is_active AND used_count < 2147483647
          AND (usage_limit IS NULL OR used_count < usage_limit)
          AND (usage_limit_per_customer IS NULL OR usage_limit_per_customer > (
            SELECT count(*) FROM promotion_redemptions
            WHERE store_id = ${storeId} AND promotion_code_id = code.id
              AND customer_id = ${customerId} AND cancelled_at IS NULL
          ))
      `;
      if (updated !== 1)
        throw new ConflictException(
          'Promotion code is inactive or has reached its limit',
        );
    }
    await tx.promotionRedemption.create({
      data: { ...redemption, orderId, storeId, customerId },
    });
  }
}

export async function cancelOrderPromotions(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  orderId: bigint,
) {
  const redemptions = await tx.promotionRedemption.updateManyAndReturn({
    where: { storeId, orderId, cancelledAt: null },
    data: { cancelledAt: new Date() },
    select: { promotionCodeId: true },
  });
  const quantities = new Map<bigint, number>();
  for (const { promotionCodeId } of redemptions) {
    if (promotionCodeId !== null) {
      quantities.set(
        promotionCodeId,
        (quantities.get(promotionCodeId) ?? 0) + 1,
      );
    }
  }
  const sortedIds = [...quantities.keys()].sort((a, b) => (a < b ? -1 : 1));
  for (const id of sortedIds) {
    const quantity = quantities.get(id)!;
    const result = await tx.promotionCode.updateMany({
      where: { id, storeId, usedCount: { gte: quantity } },
      data: { usedCount: { decrement: quantity } },
    });
    if (result.count !== 1)
      throw new ConflictException('Promotion usage requires reconciliation');
  }
}
