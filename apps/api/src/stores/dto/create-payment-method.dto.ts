import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { PaymentMethodType } from '../../generated/prisma/client';

export class CreatePaymentMethodDto extends createZodDto(z.strictObject({
  name: z.string().trim().min(1).max(100),
  type: z.enum(PaymentMethodType),
})) {}
