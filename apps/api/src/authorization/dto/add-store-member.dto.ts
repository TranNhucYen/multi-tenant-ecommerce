import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../pipes/positive-bigint-id.pipe';

export const addStoreMemberSchema = z.object({
  userId: positiveBigIntIdSchema,
  roleId: positiveBigIntIdSchema,
});

export class AddStoreMemberDto extends createZodDto(addStoreMemberSchema) {}
