import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { maxStock } from '../stock-lock';

export class DamagedStockDto extends createZodDto(
  z.strictObject({
    requestId: z.uuid().transform((value) => value.toLowerCase()),
    quantity: z.number().int().min(1).max(maxStock),
    reason: z.string().trim().min(1).max(1000),
    fromSellableStock: z.literal(true),
  }),
) {}
