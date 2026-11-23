import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const accountDetailsSchema = z.object({
  fullName: z.string().trim().min(1),
  email: z.email(),
  password: z.string().min(8),
  phone: z.string().trim().min(1).optional(),
});

export class RegisterSellerDto extends createZodDto(accountDetailsSchema) {}
