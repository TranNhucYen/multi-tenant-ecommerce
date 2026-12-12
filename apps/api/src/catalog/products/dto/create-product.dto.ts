import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../../../authorization/pipes/positive-bigint-id.pipe';
import { moneySchema } from '../../../common/money.validation';
import { openingStockSchema } from '../../../inventory/dto/opening-stock.dto';
import { maxStock } from '../../../inventory/stock-lock';

const unitName = z.string().trim().min(1).max(50);
const barcode = z.string().trim().min(1).max(100);

const variantSchema = z
  .object({
    name: z.string().trim().min(1).max(150).default('Mặc định'),
    sku: z.string().trim().min(1).max(100),
    baseUnitName: unitName,
    price: moneySchema,
    barcode: barcode.optional(),
    additionalUnits: z
      .array(
        z.object({
          name: unitName,
          conversionRate: z.number().int().min(1).max(maxStock),
          price: moneySchema,
          barcode: barcode.optional(),
        }),
      )
      .max(20)
      .optional(),
    attributes: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(100),
          value: z.string().trim().min(1).max(150),
        }),
      )
      .max(20)
      .optional(),
    openingStock: openingStockSchema.optional(),
  })
  .superRefine((variant, ctx) => {
    const unitNames = [
      variant.baseUnitName,
      ...(variant.additionalUnits?.map(({ name }) => name) ?? []),
    ];
    if (
      new Set(unitNames.map((name) => name.toLowerCase())).size !==
      unitNames.length
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['additionalUnits'],
        message: 'Unit names must be unique within a variant',
      });
    }
    const attributes = variant.attributes ?? [];
    if (
      new Set(attributes.map(({ name }) => name.toLowerCase())).size !==
      attributes.length
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['attributes'],
        message: 'Each attribute can appear only once per variant',
      });
    }
  });

export const createProductSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional(),
  categoryId: positiveBigIntIdSchema.optional(),
  variants: z
    .array(variantSchema)
    .min(1)
    .max(100)
    .refine(
      (variants) =>
        new Set(variants.map(({ sku }) => sku)).size === variants.length,
      'Each variant must have a unique SKU',
    ),
});

export class CreateProductDto extends createZodDto(createProductSchema) {}
