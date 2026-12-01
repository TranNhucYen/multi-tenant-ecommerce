import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../pipes/positive-bigint-id.pipe';

export const changeMemberRoleSchema = z.object({
  roleId: positiveBigIntIdSchema,
});

export class ChangeMemberRoleDto extends createZodDto(changeMemberRoleSchema) {}
