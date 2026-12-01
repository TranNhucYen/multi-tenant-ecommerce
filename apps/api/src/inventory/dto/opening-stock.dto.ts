import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const openingStockSchema = z.strictObject({
  quantity: z.number().int().min(1).max(2_147_483_647),
  unitCost: z.string().regex(/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/),
  note: z.string().trim().max(1000).optional(),
});

export class OpeningStockDto extends createZodDto(openingStockSchema) {}
