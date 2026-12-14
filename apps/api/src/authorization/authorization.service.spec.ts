import { describe, expect, it, jest } from '@jest/globals';
import { AuthorizationService } from './authorization.service';

describe('AuthorizationService', () => {
  it('returns JSON-safe identifiers for roles and their permissions', async () => {
    const prisma = {
      role: { findMany: async () => [{ id: 2n, storeId: 3n, code: null, name: 'Cashier' }] },
      rolePermission: { findMany: async () => [{ roleId: 2n, permissionId: 5n }] },
      permission: { findMany: async () => [{ id: 5n, code: 'order:view', description: 'View orders' }] },
    };
    const roles = await new AuthorizationService(prisma as never).listRoles(3n);
    expect(roles).toEqual([{
      id: '2',
      storeId: '3',
      code: null,
      name: 'Cashier',
      permissions: [{ id: '5', code: 'order:view', description: 'View orders' }],
    }]);
  });

  it('checks permissions through the active membership role in the requested store', async () => {
    const findMembership = jest
      .fn<(args: unknown) => Promise<{ status: 'active'; roleId: bigint }>>()
      .mockResolvedValue({
      status: 'active',
      roleId: 12n,
    });
    const findAssignments = jest
      .fn<(args: unknown) => Promise<{ permissionId: bigint }[]>>()
      .mockResolvedValue([{ permissionId: 4n }, { permissionId: 5n }]);
    const findPermissions = jest
      .fn<(args: unknown) => Promise<{ code: string }[]>>()
      .mockResolvedValue([{ code: 'product:view' }, { code: 'inventory:view' }]);
    const prisma = {
      storeMember: { findUnique: findMembership },
      rolePermission: { findMany: findAssignments },
      permission: { findMany: findPermissions },
    };
    const service = new AuthorizationService(prisma as never);

    await expect(
      service.hasPermissions(8n, 3n, ['product:view', 'inventory:view']),
    ).resolves.toBe(true);
    expect(findMembership).toHaveBeenCalledWith({
      where: { userId_storeId: { userId: 8n, storeId: 3n } },
      select: { status: true, roleId: true },
    });
    expect(findAssignments).toHaveBeenCalledWith({
      where: { roleId: 12n },
      select: { permissionId: true },
    });
  });

  it('denies inactive members without loading role permissions', async () => {
    const findMembership = jest
      .fn<(args: unknown) => Promise<{ status: 'inactive'; roleId: bigint }>>()
      .mockResolvedValue({
      status: 'inactive',
      roleId: 12n,
    });
    const findAssignments = jest.fn<(args: unknown) => Promise<unknown>>();
    const prisma = {
      storeMember: { findUnique: findMembership },
      rolePermission: { findMany: findAssignments },
      permission: { findMany: jest.fn() },
    };
    const service = new AuthorizationService(prisma as never);

    await expect(service.hasPermissions(8n, 3n, ['product:view'])).resolves.toBe(
      false,
    );
    expect(findAssignments).not.toHaveBeenCalled();
  });

  it('denies access when the user is not a member of the requested store', async () => {
    const findMembership = jest
      .fn<(args: unknown) => Promise<null>>()
      .mockResolvedValue(null);
    const findAssignments = jest.fn<(args: unknown) => Promise<unknown>>();
    const prisma = {
      storeMember: { findUnique: findMembership },
      rolePermission: { findMany: findAssignments },
      permission: { findMany: jest.fn() },
    };
    const service = new AuthorizationService(prisma as never);

    await expect(service.hasPermissions(8n, 99n, ['product:view'])).resolves.toBe(
      false,
    );
    expect(findMembership).toHaveBeenCalledWith({
      where: { userId_storeId: { userId: 8n, storeId: 99n } },
      select: { status: true, roleId: true },
    });
    expect(findAssignments).not.toHaveBeenCalled();
  });

  it('does not let a role manager grant a permission they do not have', async () => {
    const transaction = {
      $queryRaw: jest
        .fn<() => Promise<{ status: 'active' }[]>>()
        .mockResolvedValue([{ status: 'active' }]),
      storeMember: {
        findUnique: jest
          .fn<(args: unknown) => Promise<{ roleId: bigint; status: 'active' }>>()
          .mockResolvedValue({ roleId: 12n, status: 'active' }),
      },
      rolePermission: {
        findMany: jest
          .fn<(args: unknown) => Promise<{ permissionId: bigint }[]>>()
          .mockResolvedValue([{ permissionId: 4n }]),
        createMany: jest.fn(),
      },
      permission: {
        findMany: jest
          .fn<(args: unknown) => Promise<{ code: string }[]>>()
          .mockResolvedValue([{ code: 'role:manage' }]),
      },
      role: { create: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn(async (work: (tx: unknown) => unknown) => work(transaction)),
    };
    const service = new AuthorizationService(prisma as never);

    await expect(
      service.createRole(8n, 3n, 'Product operator', ['product:create']),
    ).rejects.toThrow('Cannot grant permissions');
    expect(transaction.role.create).not.toHaveBeenCalled();
  });

  it('keeps the last active role manager from being deactivated', async () => {
    const updateMember = jest.fn();
    const transaction = {
      $queryRaw: jest
        .fn<(args: unknown) => Promise<unknown>>()
        .mockResolvedValue([{ status: 'active' }]),
      storeMember: {
        findUnique: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValueOnce({ roleId: 12n, status: 'active' })
          .mockResolvedValueOnce({ roleId: 12n, status: 'active' }),
        findMany: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValue([{ userId: 8n, roleId: 12n }]),
        update: updateMember,
      },
      rolePermission: {
        findMany: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValueOnce([{ permissionId: 20n }, { permissionId: 21n }])
          .mockResolvedValueOnce([{ roleId: 12n, permissionId: 21n }]),
      },
      permission: {
        findMany: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValue([{ code: 'staff:manage' }]),
        findUnique: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValue({ id: 21n }),
      },
      store: {
        findUnique: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValue({ ownerId: 1n }),
      },
      role: {
        findUnique: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValue({ code: 'manager' }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (work: (tx: unknown) => unknown) => work(transaction)),
    };
    const service = new AuthorizationService(prisma as never);

    await expect(
      service.changeMemberStatus(8n, 3n, 8n, 'inactive'),
    ).rejects.toThrow('at least one active member with role:manage');
    expect(updateMember).not.toHaveBeenCalled();
  });

  it('does not allow the owner role permissions to be replaced', async () => {
    const deleteAssignments = jest.fn();
    const transaction = {
      $queryRaw: jest
        .fn<(args: unknown) => Promise<unknown>>()
        .mockResolvedValue([{ status: 'active' }]),
      storeMember: {
        findUnique: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValue({ roleId: 12n, status: 'active' }),
      },
      rolePermission: {
        findMany: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValue([{ permissionId: 20n }]),
        deleteMany: deleteAssignments,
      },
      permission: {
        findMany: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValue([{ code: 'role:manage' }, { code: 'product:view' }]),
      },
      role: {
        findFirst: jest
          .fn<(args: unknown) => Promise<unknown>>()
          .mockResolvedValue({
            id: 12n,
            storeId: 3n,
            code: 'owner',
            name: 'Chủ cửa hàng',
          }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (work: (tx: unknown) => unknown) => work(transaction)),
    };
    const service = new AuthorizationService(prisma as never);

    await expect(
      service.replaceRolePermissions(8n, 3n, 12n, ['product:view']),
    ).rejects.toThrow('owner role permissions cannot be changed');
    expect(deleteAssignments).not.toHaveBeenCalled();
  });
});
