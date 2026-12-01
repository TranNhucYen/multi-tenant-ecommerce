import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const changeMemberRoleSchema = z.object({
  roleId: z.string().regex(/^[1-9]\d*$/, 'ID must be a positive integer'),
});

export class ChangeMemberRoleDto extends createZodDto(changeMemberRoleSchema) {}
