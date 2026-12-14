import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { isReceivingStopped } from '../purchase-order-note';

export class EndPurchaseReceivingDto extends createZodDto(
  z.strictObject({
    reason: z
      .string()
      .trim()
      .min(1)
      .max(2000)
      .refine(
        (value) => !isReceivingStopped(value),
        'The reason contains a reserved purchase order note marker',
      ),
  }),
) {}
