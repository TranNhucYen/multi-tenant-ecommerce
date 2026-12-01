import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const updateRoleSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export class UpdateRoleDto extends createZodDto(updateRoleSchema) {}
