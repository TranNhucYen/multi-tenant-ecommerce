import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const createSupplierSchema = z.object({
  name: z.string().trim().min(1).max(150),
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().pipe(z.email()).optional(),
  address: z.string().trim().max(500).optional(),
  taxCode: z.string().trim().max(50).optional(),
  note: z.string().trim().max(2000).optional(),
});

export class CreateSupplierDto extends createZodDto(createSupplierSchema) {}
