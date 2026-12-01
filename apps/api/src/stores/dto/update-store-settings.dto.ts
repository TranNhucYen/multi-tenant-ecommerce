import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const updateStoreSettingsSchema = z
  .object({
    currencyCode: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/)
      .transform((value) => value.toUpperCase())
      .optional(),
    timezone: z.string().trim().min(1).max(100).optional(),
    orderCodePrefix: z.string().trim().min(1).max(30).optional(),
    invoiceCodePrefix: z.string().trim().min(1).max(30).optional(),
    lowStockThreshold: z.number().int().min(0).max(2_147_483_647).optional(),
    onlineRequiresConfirmation: z.boolean().optional(),
    useProcessingStep: z.boolean().optional(),
    deductStockAt: z.enum(['created', 'confirmed']).optional(),
    shippingEnabled: z.boolean().optional(),
  })
  .strict()
  .refine((settings) => Object.keys(settings).length > 0, {
    message: 'At least one store setting must be provided',
  });

export class UpdateStoreSettingsDto extends createZodDto(
  updateStoreSettingsSchema,
) {}
