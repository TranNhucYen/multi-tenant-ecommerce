import { describe, expect, it, jest } from '@jest/globals';
import { Prisma } from '../generated/prisma/client';
import { createPromotionCodeSchema, createPromotionSchema } from './dto/promotion.dto';
import type { PromotionsService as ServiceType } from './promotions.service';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

const { PromotionsService } = jest.requireActual<{
  PromotionsService: typeof ServiceType;
}>('./promotions.service');

const input = {
  name: 'Coffee sale',
  scope: 'product',
  discountType: 'percentage',
  discountValue: '10',
  startsAt: '2030-12-01T00:00:00+07:00',
  endsAt: '2030-12-31T00:00:00+07:00',
  productIds: ['9'],
} as const;

const draft = {
  id: 5n,
  storeId: 1n,
  createdBy: 7n,
  status: 'draft',
  discountValue: new Prisma.Decimal('10'),
  minOrderAmount: new Prisma.Decimal(0),
  promotionProducts: [{ productId: 9n }],
  promotionCodes: [],
};

function setup(currencyCode = 'VND') {
  const tx = {
    $queryRaw: jest.fn<() => Promise<unknown[]>>().mockResolvedValue([{ status: 'active' }]),
    storeSetting: {
      findUnique: jest.fn<(args: Prisma.StoreSettingFindUniqueArgs) => Promise<{ currencyCode: string }>>()
        .mockResolvedValue({ currencyCode }),
    },
    product: {
      count: jest.fn<(args: Prisma.ProductCountArgs) => Promise<number>>().mockResolvedValue(1),
    },
    promotion: {
      create: jest.fn<(args: Prisma.PromotionCreateArgs) => Promise<unknown>>().mockResolvedValue(draft),
      findUnique: jest.fn<(args: unknown) => Promise<unknown>>().mockResolvedValue({ id: 5n }),
      updateManyAndReturn: jest.fn<(args: Prisma.PromotionUpdateManyAndReturnArgs) => Promise<unknown[]>>()
        .mockResolvedValue([]),
    },
    promotionCode: {
      findFirst: jest.fn<(args: Prisma.PromotionCodeFindFirstArgs) => Promise<unknown>>()
        .mockResolvedValue(null),
      create: jest.fn<(args: Prisma.PromotionCodeCreateArgs) => Promise<unknown>>()
        .mockImplementation(async ({ data }) => ({ ...data, id: 2n })),
      updateManyAndReturn: jest.fn<(args: Prisma.PromotionCodeUpdateManyAndReturnArgs) => Promise<unknown[]>>()
        .mockResolvedValue([]),
    },
  };
  const service = new PromotionsService({
    $transaction: (work: (client: typeof tx) => unknown) => work(tx),
  } as never);
  return { service, tx };
}

describe('promotion DTOs', () => {
  it.each([
    { productIds: [] },
    { productIds: ['9', '9'] },
    { scope: 'order' },
    { discountValue: '100.01' },
    { discountType: 'fixed_amount', maxDiscountAmount: '10' },
    { endsAt: input.startsAt },
  ])('rejects invalid promotion rules (%j)', (override) => {
    expect(createPromotionSchema.safeParse({ ...input, ...override }).success).toBe(false);
  });

  it('normalizes code input and rejects non-positive limits', () => {
    expect(createPromotionCodeSchema.parse({ code: ' coffee10 ' })).toEqual({ code: 'COFFEE10' });
    expect(createPromotionCodeSchema.safeParse({ code: 'COFFEE10', usageLimitPerCustomer: 0 }).success)
      .toBe(false);
  });
});

describe('PromotionsService', () => {
  it.each([
    { discountType: 'fixed_amount', discountValue: '5000.50', field: 'discountValue' },
    { minOrderAmount: '5000.50', field: 'minOrderAmount' },
    { maxDiscountAmount: '5000.50', field: 'maxDiscountAmount' },
  ])('rejects fractional VND amounts for $field', async ({ field, ...override }) => {
    const { service, tx } = setup();
    await expect(service.create(1n, 7n, createPromotionSchema.parse({ ...input, ...override })))
      .rejects.toMatchObject({ status: 400, message: `${field} must be a whole amount for VND` });
    expect(tx.promotion.create).not.toHaveBeenCalled();
  });

  it('accepts fractional percentages for VND stores', async () => {
    const { service, tx } = setup();
    await service.create(1n, 7n, createPromotionSchema.parse({ ...input, discountValue: '12.5' }));
    expect(tx.promotion.create.mock.calls[0]?.[0].data.discountValue.toString()).toBe('12.5');
  });

  it('accepts decimal amounts under the existing format for other currencies', async () => {
    const { service, tx } = setup('USD');
    await service.create(1n, 7n, createPromotionSchema.parse({
      ...input, discountType: 'fixed_amount', discountValue: '5.50', minOrderAmount: '10.50',
    }));
    expect(tx.storeSetting.findUnique).toHaveBeenCalledWith({
      where: { storeId: 1n }, select: { currencyCode: true },
    });
    expect(tx.promotion.create.mock.calls[0]?.[0].data).toMatchObject({ minOrderAmount: '10.50' });
  });

  it('creates a draft and attaches products from the same store', async () => {
    const { service, tx } = setup();
    await expect(service.create(1n, 7n, createPromotionSchema.parse(input)))
      .resolves.toMatchObject({ id: '5', status: 'draft', productIds: ['9'] });
    expect(tx.product.count).toHaveBeenCalledWith({ where: { storeId: 1n, id: { in: [9n] } } });
    expect(tx.promotion.create.mock.calls[0]?.[0].data).toMatchObject({
      storeId: 1n, createdBy: 7n, promotionProducts: { create: [{ productId: 9n }] },
    });
  });

  it('rejects products absent from the store', async () => {
    const { service, tx } = setup();
    tx.product.count.mockResolvedValueOnce(0);
    await expect(service.create(1n, 7n, createPromotionSchema.parse(input)))
      .rejects.toMatchObject({ status: 404 });
    expect(tx.promotion.create).not.toHaveBeenCalled();
  });

  it('only activates a promotion with an end date in the future', async () => {
    const { service, tx } = setup();
    await expect(service.setStatus(1n, 5n, 'active')).rejects.toMatchObject({ status: 409 });
    expect(tx.promotion.updateManyAndReturn.mock.calls[0]?.[0]).toMatchObject({
      where: { id: 5n, storeId: 1n, endsAt: { gt: expect.any(Date) } },
      data: { status: 'active' },
    });
    tx.promotion.updateManyAndReturn.mockResolvedValueOnce([{ ...draft, status: 'active' }]);
    await expect(service.setStatus(1n, 5n, 'active')).resolves.toMatchObject({ status: 'active' });
  });

  it('saves normalized codes with both usage limits', async () => {
    const { service, tx } = setup();
    const result = await service.createCode(1n, 5n, {
      code: ' coffee10 ', usageLimit: 30, usageLimitPerCustomer: 1,
    });
    expect(result).toMatchObject({ code: 'COFFEE10', usageLimit: 30, usageLimitPerCustomer: 1 });
    expect(tx.promotionCode.create.mock.calls[0]?.[0].data).toMatchObject({
      storeId: 1n, promotionId: 5n, code: 'COFFEE10',
    });
  });

  it('rejects a code that already exists in the same store regardless of case', async () => {
    const { service, tx } = setup();
    tx.promotionCode.findFirst.mockResolvedValueOnce({ id: 2n });
    await expect(service.createCode(1n, 5n, { code: 'coffee10' })).rejects.toMatchObject({ status: 409 });
    expect(tx.promotionCode.findFirst).toHaveBeenCalledWith({
      where: { storeId: 1n, code: { equals: 'COFFEE10', mode: 'insensitive' } },
      select: { id: true },
    });
    expect(tx.promotionCode.create).not.toHaveBeenCalled();
  });

  it('only changes a code that belongs to the requested store and promotion', async () => {
    const { service, tx } = setup();
    await expect(service.setCodeStatus(1n, 5n, 2n, false)).rejects.toMatchObject({ status: 404 });
    expect(tx.promotionCode.updateManyAndReturn).toHaveBeenCalledWith({
      where: { storeId: 1n, promotionId: 5n, id: 2n },
      data: { isActive: false },
    });
  });
});
