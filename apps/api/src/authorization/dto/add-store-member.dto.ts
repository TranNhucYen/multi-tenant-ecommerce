import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const idSchema = z.string().regex(/^[1-9]\d*$/, 'ID must be a positive integer');

export const addStoreMemberSchema = z.object({
  userId: idSchema,
  roleId: idSchema,
});

export class AddStoreMemberDto extends createZodDto(addStoreMemberSchema) {}
