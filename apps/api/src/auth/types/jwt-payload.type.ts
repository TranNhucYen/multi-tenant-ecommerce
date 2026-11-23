export interface jwtPayload {
  sub: string;
  type: 'access' | 'refresh';
}

export interface AuthenticatedUser {
  id: bigint;
  type: 'admin' | 'seller';
  adminRole: 'super_admin' | 'manager' | 'operator' | null;
}
