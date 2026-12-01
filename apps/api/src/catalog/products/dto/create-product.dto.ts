import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../../../authorization/pipes/positive-bigint-id.pipe';

const variantSchema = z.object({
  name: z.string().trim().min(1).max(150).default('Mặc định'),
  sku: z.string().trim().min(1).max(100),
  baseUnitName: z.string().trim().min(1).max(50),
  price: z.string().regex(/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/),
  barcode: z.string().trim().min(1).max(100).optional(),
});

export const createProductSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional(),
  categoryId: positiveBigIntIdSchema.optional(),
  variants: z.array(variantSchema).min(1).max(100),
});

export class CreateProductDto extends createZodDto(createProductSchema) {}
