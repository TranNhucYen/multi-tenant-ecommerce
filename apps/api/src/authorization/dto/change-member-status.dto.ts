import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const changeMemberStatusSchema = z.object({
  status: z.enum(['active', 'inactive']),
});

export class ChangeMemberStatusDto extends createZodDto(changeMemberStatusSchema) {}
