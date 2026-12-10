import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class UpdatePaymentMethodDto extends createZodDto(
  z.strictObject({ isActive: z.boolean() }),
) {}
