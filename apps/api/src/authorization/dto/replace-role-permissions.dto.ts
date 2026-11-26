import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { PERMISSIONS, type PermissionCode } from '../permission-catalog';

const permissionCodes = Object.keys(PERMISSIONS) as [
  PermissionCode,
  ...PermissionCode[],
];

export const replaceRolePermissionsSchema = z.object({
  permissions: z.array(z.enum(permissionCodes)),
});

export class ReplaceRolePermissionsDto extends createZodDto(
  replaceRolePermissionsSchema,
) {}
