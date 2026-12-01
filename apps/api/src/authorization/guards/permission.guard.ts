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
import {
  PERMISSION_KEY,
  SKIP_STORE_PERMISSION_KEY,
} from '../decorators/require-permissions.decorator';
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
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.authUser) {
      throw new UnauthorizedException('Authenticated user is required');
    }

    const skipStorePermissionCheck = this.reflector.getAllAndOverride<boolean>(
      SKIP_STORE_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (skipStorePermissionCheck) return true;

    const requiredPermissions = this.reflector.getAllAndOverride<PermissionCode[]>(
      PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions?.length) {
      throw new ForbiddenException(
        'Endpoint must declare required permissions or explicitly skip store permission checks',
      );
    }

    if (request.authUser.type !== 'seller') {
      throw new ForbiddenException('Store permissions are only available to sellers');
    }

    const storeIdValue = request.params['storeId'];
    if (typeof storeIdValue !== 'string' || !/^[1-9]\d*$/.test(storeIdValue)) {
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
