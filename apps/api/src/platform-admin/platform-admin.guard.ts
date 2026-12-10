import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';

export type PlatformAdminRequest = Request & { authUser: AuthenticatedUser };

export function requirePlatformManager(
  actor: Pick<AuthenticatedUser, 'type' | 'adminRole'> | undefined,
) {
  if (
    actor?.type !== 'admin' ||
    (actor.adminRole !== 'manager' && actor.adminRole !== 'super_admin')
  ) {
    throw new ForbiddenException('Platform management access is required');
  }
  return actor.adminRole;
}

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<PlatformAdminRequest>();
    requirePlatformManager(request.authUser);
    return true;
  }
}
