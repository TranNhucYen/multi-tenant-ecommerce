import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';

export const wholeAmountPattern = /^(?:0|[1-9]\d{0,12})$/;
const decimalAmountPattern = /^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/;
const money = z.string().regex(decimalAmountPattern);
const positiveMoney = money.refine((value) => /[1-9]/.test(value), {
  message: 'Amount must be greater than zero',
});

export const createPromotionSchema = z.strictObject({
  name: z.string().trim().min(1).max(150),
  description: z.string().trim().max(2000).optional(),
  scope: z.enum(['order', 'product']),
  discountType: z.enum(['percentage', 'fixed_amount']),
  discountValue: positiveMoney,
  maxDiscountAmount: positiveMoney.optional(),
  minOrderAmount: money.optional(),
  startsAt: z.iso.datetime({ offset: true }),
  endsAt: z.iso.datetime({ offset: true }),
  isPublic: z.boolean().optional(),
  productIds: z.array(positiveBigIntIdSchema).max(500)
    .refine((ids) => new Set(ids).size === ids.length, 'Product IDs must be unique')
    .optional(),
}).superRefine((value, ctx) => {
  if (new Date(value.endsAt) <= new Date(value.startsAt)) {
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'End must be after start' });
  }
  const hasProducts = (value.productIds?.length ?? 0) > 0;
  if (value.scope === 'product' && !hasProducts) {
    ctx.addIssue({ code: 'custom', path: ['productIds'], message: 'Select at least one product' });
  }
  if (value.scope === 'order' && hasProducts) {
    ctx.addIssue({ code: 'custom', path: ['productIds'], message: 'Order promotions do not target products' });
  }
  if (value.discountType === 'percentage' && Number(value.discountValue) > 100) {
    ctx.addIssue({ code: 'custom', path: ['discountValue'], message: 'Percentage cannot exceed 100' });
  }
  if (value.discountType === 'fixed_amount' && value.maxDiscountAmount !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['maxDiscountAmount'], message: 'A cap only applies to percentage discounts' });
  }
});

export const createPromotionCodeSchema = z.strictObject({
  code: z.string().trim().toUpperCase().min(1).max(100),
  usageLimit: z.number().int().min(1).max(2_147_483_647).optional(),
  usageLimitPerCustomer: z.number().int().min(1).max(2_147_483_647).optional(),
});

export class CreatePromotionDto extends createZodDto(createPromotionSchema) {}
export class CreatePromotionCodeDto extends createZodDto(createPromotionCodeSchema) {}
export class SetPromotionStatusDto extends createZodDto(z.strictObject({
  status: z.enum(['active', 'inactive']),
})) {}
export class SetPromotionCodeStatusDto extends createZodDto(z.strictObject({
  isActive: z.boolean(),
})) {}
