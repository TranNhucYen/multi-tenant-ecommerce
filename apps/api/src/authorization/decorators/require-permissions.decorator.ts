import { SetMetadata } from '@nestjs/common';
import type { PermissionCode } from '../permission-catalog';

export const PERMISSION_KEY = 'permissions';

export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(PERMISSION_KEY, permissions);

