import { describe, expect, it, jest } from '@jest/globals';
import { Prisma } from '../generated/prisma/client';
import { priceOrder } from './order-promotions';

const money = (value: number) => new Prisma.Decimal(value);
const lines = [{ productId: 1n, unitPrice: money(200_000), quantity: 1 }];

function promotion(
  id: bigint,
  scope: 'product' | 'order',
  value: number,
  discountType: 'fixed_amount' | 'percentage' = 'fixed_amount',
) {
  return {
    id,
    scope,
    discountType,
    discountValue: money(value),
    minOrderAmount: money(0),
    maxDiscountAmount: null,
    promotionProducts: scope === 'product' ? [{ productId: 1n }] : [],
  };
}

function transaction(
  options: ReturnType<typeof promotion>[],
  matchedCodes: { id: bigint; promotion_id: bigint; code: string }[] = [],
) {
  const query = jest.fn<() => Promise<unknown[]>>();
  if (matchedCodes.length) query.mockResolvedValueOnce(matchedCodes);
  query.mockResolvedValueOnce(options.map(({ id }) => ({ id })));
  return {
    $queryRaw: query,
    promotion: { findMany: jest.fn().mockReturnValue(options) },
  } as unknown as Prisma.TransactionClient;
}

describe('automatic promotion selection', () => {
  it('uses the lowest positive discount for overlapping products, regardless of promotion ID', async () => {
    const tx = transaction([
      promotion(1n, 'product', 30_000),
      promotion(2n, 'product', 0.0001, 'percentage'),
      promotion(3n, 'product', 10, 'percentage'),
    ]);
    const result = await priceOrder(tx, 1n, [], lines, 'VND');
    expect(result.redemptions).toEqual([
      { promotionId: 3n, promotionCodeId: null, discountAmount: money(20_000) },
    ]);
  });

  it('compares order promotion amounts after product discounts and keeps the smallest eligible amount', async () => {
    const tx = transaction([
      promotion(1n, 'order', 18_000),
      promotion(2n, 'order', 10, 'percentage'),
      promotion(3n, 'product', 50_000),
    ]);
    const result = await priceOrder(tx, 1n, [], lines, 'VND');
    expect(result.orderDiscountAmount).toEqual(money(15_000));
    expect(result.redemptions.map(({ promotionId }) => promotionId)).toEqual([
      3n,
      2n,
    ]);
  });

  it('honors an explicitly entered product or order code over a smaller automatic discount', async () => {
    const tx = transaction(
      [
        promotion(1n, 'product', 10_000),
        promotion(2n, 'product', 30_000),
        promotion(3n, 'order', 2_000),
        promotion(4n, 'order', 5_000),
      ],
      [
        { id: 10n, promotion_id: 2n, code: 'PRODUCT' },
        { id: 11n, promotion_id: 4n, code: 'ORDER' },
      ],
    );
    const result = await priceOrder(tx, 1n, ['PRODUCT', 'ORDER'], lines, 'VND');
    expect(result.redemptions).toEqual([
      { promotionId: 2n, promotionCodeId: 10n, discountAmount: money(30_000) },
      { promotionId: 4n, promotionCodeId: 11n, discountAmount: money(5_000) },
    ]);
  });
});
