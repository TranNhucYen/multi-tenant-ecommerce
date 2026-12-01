import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';
import type { ExecutionContext } from '@nestjs/common';
import { AuthorizationService } from '../authorization.service';
import {
  PERMISSION_KEY,
  SKIP_STORE_PERMISSION_KEY,
} from '../decorators/require-permissions.decorator';
import { PermissionsGuard } from './permission.guard';

function makeContext(authUser?: { id: bigint; type: 'seller'; adminRole: null }) {
  const request = { authUser, params: { storeId: '3' } };
  const context = {
    getHandler: () => function endpoint() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => request }),
  };
  return context as unknown as ExecutionContext;
}

describe('PermissionsGuard', () => {
  it('checks the declared permissions for the store in the route', async () => {
    const getAllAndOverride = jest.fn((key: string) =>
      key === PERMISSION_KEY ? ['product:view'] : undefined,
    );
    const hasPermissions = jest
      .fn<(userId: bigint, storeId: bigint, permissions: string[]) => Promise<boolean>>()
      .mockResolvedValue(true);
    const reflector = { getAllAndOverride };
    const authorization = { hasPermissions };
    const guard = new PermissionsGuard(reflector as never, authorization as never);

    await expect(
      guard.canActivate(makeContext({ id: 8n, type: 'seller', adminRole: null })),
    ).resolves.toBe(true);
    expect(hasPermissions).toHaveBeenCalledWith(8n, 3n, ['product:view']);
  });

  it('denies endpoints without permission metadata unless explicitly skipped', async () => {
    const getAllAndOverride = jest.fn((key: string) =>
      key === SKIP_STORE_PERMISSION_KEY ? undefined : undefined,
    );
    const guard = new PermissionsGuard(
      { getAllAndOverride } as never,
      { hasPermissions: jest.fn() } as unknown as AuthorizationService,
    );

    await expect(
      guard.canActivate(makeContext({ id: 8n, type: 'seller', adminRole: null })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('requires authentication even on explicitly skipped store checks', async () => {
    const getAllAndOverride = jest.fn((key: string) =>
      key === SKIP_STORE_PERMISSION_KEY ? true : undefined,
    );
    const guard = new PermissionsGuard(
      { getAllAndOverride } as never,
      { hasPermissions: jest.fn() } as unknown as AuthorizationService,
    );

    await expect(guard.canActivate(makeContext())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
