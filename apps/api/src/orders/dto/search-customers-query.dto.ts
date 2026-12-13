import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class SearchCustomersQueryDto extends createZodDto(
  z.object({ search: z.string().trim().min(2).max(254).optional() }),
) {}
