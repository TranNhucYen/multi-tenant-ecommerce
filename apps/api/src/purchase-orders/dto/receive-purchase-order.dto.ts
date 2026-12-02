import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';

export const receivePurchaseOrderSchema = z.object({
  items: z.array(z.object({
    variantId: positiveBigIntIdSchema,
    quantity: z.number().int().positive().max(1_000_000),
  })).min(1).max(500)
    .refine((items) => new Set(items.map((item) => item.variantId)).size === items.length, {
      message: 'Each product variant can appear only once',
    }),
});

export class ReceivePurchaseOrderDto extends createZodDto(receivePurchaseOrderSchema) {}
