import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';

import type { AuthenticatedUser } from '../types/jwt-payload.type';

type AuthenticatedRequest = Request & { authUser?: AuthenticatedUser };

@Injectable()
export class SuperAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.authUser;

    if (user?.type !== 'admin' || user.adminRole !== 'super_admin') {
      throw new ForbiddenException('Superadmin access is required');
    }

    return true;
  }
}
