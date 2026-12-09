import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { storeSlugSchema } from '../storefront.validation';

export const createStoreSchema = z.object({
  name: z.string().trim().min(1).max(150),
  slug: storeSlugSchema,
  description: z.string().trim().max(2000).optional(),
  phone: z.string().trim().max(30).optional(),
  email: z.email().optional(),
  address: z.string().trim().max(500).optional(),
  taxCode: z.string().trim().max(50).optional(),
});

export class CreateStoreDto extends createZodDto(createStoreSchema) {}
