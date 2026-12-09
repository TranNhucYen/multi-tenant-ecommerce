import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class CreateCustomerAddressDto extends createZodDto(
  z.strictObject({
    receiverName: z.string().trim().min(1).max(200),
    receiverPhone: z.string().trim().min(1).max(32),
    province: z.string().trim().min(1).max(100),
    district: z.string().trim().min(1).max(100),
    ward: z.string().trim().min(1).max(100),
    addressLine: z.string().trim().min(1).max(250),
  }),
) {}
