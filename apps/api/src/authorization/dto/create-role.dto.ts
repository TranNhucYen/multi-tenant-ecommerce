import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { PERMISSIONS, type PermissionCode } from '../permission-catalog';

const permissionCodes = Object.keys(PERMISSIONS) as [
  PermissionCode,
  ...PermissionCode[],
];

export const createRoleSchema = z.object({
  name: z.string().trim().min(1).max(100),
  permissions: z.array(z.enum(permissionCodes)).default([]),
});

export class CreateRoleDto extends createZodDto(createRoleSchema) {}
