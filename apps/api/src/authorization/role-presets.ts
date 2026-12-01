import { PERMISSIONS, type PermissionCode } from './permission-catalog';

export const OWNER_PERMISSIONS = Object.keys(PERMISSIONS) as PermissionCode[];

export const MANAGER_PERMISSIONS = OWNER_PERMISSIONS.filter(
  (permission) => permission !== 'role:manage',
);

export const CASHIER_PERMISSIONS: PermissionCode[] = [
  'product:view',
  'inventory:view',
  'order:view',
  'order:create',
  'customer:view',
  'payment:record',
];

export const DEFAULT_ROLE_PRESETS = [
  { code: 'owner', name: 'Chủ cửa hàng', permissions: OWNER_PERMISSIONS },
  { code: 'manager', name: 'Quản lý', permissions: MANAGER_PERMISSIONS },
  { code: 'cashier', name: 'Thu ngân', permissions: CASHIER_PERMISSIONS },
] as const;
