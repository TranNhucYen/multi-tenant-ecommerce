export type Permission = { code: string; description: string | null };

export type RoleSummary = { id: string; code: string | null; name: string };
export type StoreRole = RoleSummary & { permissions: Permission[] };

export type StoreMember = {
  user: {
    id: string;
    fullName: string;
    email: string;
    phone: string | null;
  };
  status: 'active' | 'inactive';
  role: RoleSummary;
};
