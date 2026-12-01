import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(150),
});

export class UpdateCategoryDto extends createZodDto(updateCategorySchema) {}
