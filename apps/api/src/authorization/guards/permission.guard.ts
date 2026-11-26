import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { AuthenticatedUser } from '../../auth/types/jwt-payload.type';
import { AuthorizationService } from '../authorization.service';
import { PERMISSION_KEY } from '../decorators/require-permissions.decorator';
import type { PermissionCode } from '../permission-catalog';

type AuthenticatedRequest = Request & {
  authUser?: AuthenticatedUser;
};

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authorizationService: AuthorizationService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions = this.reflector.getAllAndOverride<PermissionCode[]>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions?.length) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.authUser) {
      throw new UnauthorizedException('Authenticated user is required');
    }
    if (request.authUser.type !== 'seller') {
      throw new ForbiddenException('Store permissions are only available to sellers');
    }

    const storeIdValue = request.params['storeId'];
    if (typeof storeIdValue !== 'string' || !/^\d+$/.test(storeIdValue)) {
      throw new BadRequestException('A valid storeId route parameter is required');
    }

    const allowed = await this.authorizationService.hasPermissions(
      request.authUser.id,
      BigInt(storeIdValue),
      requiredPermissions,
    );
    if (!allowed) {
      throw new ForbiddenException('You do not have the required store permissions');
    }
    return true;
  }
}
