import { describe, expect, it } from '@jest/globals';
import { Prisma } from '../generated/prisma/client';
import { calculatePromotionDiscounts } from './calculate-promotion-discounts';

const decimal = (value: string | number) => new Prisma.Decimal(value);
const line = (productId: bigint, price: string | number, quantity = 1) => ({
  productId, unitPrice: decimal(price), quantity,
});

const productPromotion = {
  id: 1n,
  scope: 'product',
  productIds: [7n],
  discountType: 'fixed_amount',
  discountValue: decimal(20_000),
  minOrderAmount: decimal(0),
  maxDiscountAmount: null,
} as const;

const orderPromotion = {
  id: 2n,
  scope: 'order',
  discountType: 'percentage',
  discountValue: decimal(10),
  minOrderAmount: decimal(0),
  maxDiscountAmount: null,
} as const;

describe('calculatePromotionDiscounts', () => {
  it('calculates the order discount after product discounts', () => {
    const result = calculatePromotionDiscounts(
      [line(7n, 200_000)],
      [orderPromotion, productPromotion],
      'VND',
    );
    expect(result.lines[0]?.discountAmount.toString()).toBe('20000');
    expect(result.subtotal.toString()).toBe('180000');
    expect(result.orderDiscountAmount.toString()).toBe('18000');
    expect(result.merchandiseTotal.toString()).toBe('162000');
    expect(result.appliedPromotions.map(({ discountAmount }) => discountAmount.toString()))
      .toEqual(['20000', '18000']);
  });

  it('checks each minimum against the correct eligible amount', () => {
    const result = calculatePromotionDiscounts(
      [line(7n, 200_000), line(8n, 100_000)],
      [
        { ...productPromotion, minOrderAmount: decimal(200_001) },
        { ...productPromotion, id: 3n },
        { ...orderPromotion, minOrderAmount: decimal(290_000) },
      ],
      'VND',
    );
    expect(result.subtotal.toString()).toBe('280000');
    expect(result.appliedPromotions.map(({ promotionId }) => promotionId)).toEqual([3n]);
  });

  it('allocates remainders without losing or adding discount units', () => {
    const result = calculatePromotionDiscounts(
      [line(7n, 1), line(7n, 1), line(7n, 1)],
      [{ ...productPromotion, discountValue: decimal(2) }],
      'VND',
    );
    expect(result.lines.map(({ discountAmount }) => discountAmount.toString())).toEqual(['1', '1', '0']);
    expect(result.subtotal.toString()).toBe('1');
  });

  it('caps discounts at the configured limit and the remaining value', () => {
    const result = calculatePromotionDiscounts(
      [line(7n, 100), line(8n, 100)],
      [productPromotion, { ...orderPromotion, maxDiscountAmount: decimal(7) }],
      'VND',
    );
    expect(result.lines[0]?.lineTotal.toString()).toBe('0');
    expect(result.orderDiscountAmount.toString()).toBe('7');
    expect(result.merchandiseTotal.toString()).toBe('93');
  });

  it.each([
    ['VND', '125'],
    ['USD', '124.88'],
  ])('rounds the percentage according to %s', (currency, amount) => {
    const result = calculatePromotionDiscounts(
      [line(7n, 999)],
      [{ ...orderPromotion, discountValue: decimal('12.5') }],
      currency,
    );
    expect(result.orderDiscountAmount.toString()).toBe(amount);
  });

  it('keeps legacy fractional VND lines nonnegative during allocation', () => {
    const result = calculatePromotionDiscounts(
      [line(7n, '1.25'), line(7n, '1.25')],
      [productPromotion],
      'VND',
    );
    expect(result.lines.map(({ lineTotal }) => lineTotal.toString())).toEqual(['0.25', '0.25']);
    expect(result.appliedPromotions[0]?.discountAmount.toString()).toBe('2');
  });

  it('rejects overlapping product promotions in either input order', () => {
    const first = { ...productPromotion, productIds: [7n, 8n], discountValue: decimal(1) };
    const second = { ...first, id: 3n, productIds: [8n] };
    const lines = [line(7n, 100), line(8n, 1)];
    expect(() => calculatePromotionDiscounts(lines, [first, second], 'VND')).toThrow(/overlapping/);
    expect(() => calculatePromotionDiscounts(lines, [second, first], 'VND')).toThrow(/overlapping/);
  });

  it('rejects duplicate promotion IDs and a second order promotion', () => {
    const lines = [line(7n, 100)];
    expect(() => calculatePromotionDiscounts(lines, [orderPromotion, orderPromotion], 'VND'))
      .toThrow(/once/);
    expect(() => calculatePromotionDiscounts(lines, [orderPromotion, { ...orderPromotion, id: 3n }], 'VND'))
      .toThrow(/Only one/);
  });
});
