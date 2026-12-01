import { SetMetadata } from '@nestjs/common';
import type { PermissionCode } from '../permission-catalog';

export const PERMISSION_KEY = 'permissions';
export const SKIP_STORE_PERMISSION_KEY = 'skip-store-permission-check';

export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(PERMISSION_KEY, permissions);

/** Marks authenticated endpoints that do not operate in a store permission context. */
export const SkipStorePermissionCheck = () =>
  SetMetadata(SKIP_STORE_PERMISSION_KEY, true);

