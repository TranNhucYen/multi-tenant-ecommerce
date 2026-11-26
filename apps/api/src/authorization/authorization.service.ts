import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PERMISSIONS, type PermissionCode } from './permission-catalog';

@Injectable()
export class AuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  async hasPermissions(
    userId: bigint,
    storeId: bigint,
    requiredPermissions: PermissionCode[],
  ): Promise<boolean> {
    const membership = await this.prisma.storeMember.findUnique({
      where: { userId_storeId: { userId, storeId } },
      select: { status: true, roleId: true },
    });

    if (!membership || membership.status !== 'active') return false;

    const granted = await this.permissionCodesForRole(
      this.prisma,
      membership.roleId,
    );

    return requiredPermissions.every((permission) => granted.has(permission));
  }

  listPermissionCatalog() {
    return Object.entries(PERMISSIONS).map(([code, description]) => ({
      code: code as PermissionCode,
      description,
    }));
  }

  async listRoles(storeId: bigint) {
    const roles = await this.prisma.role.findMany({
      where: { storeId },
      orderBy: { createdAt: 'asc' },
    });
    const assignments = await this.prisma.rolePermission.findMany({
      where: { roleId: { in: roles.map(({ id }) => id) } },
    });
    const permissionIds = [...new Set(assignments.map(({ permissionId }) => permissionId))];
    const permissions = await this.prisma.permission.findMany({
      where: { id: { in: permissionIds } },
      select: { id: true, code: true, description: true },
    });
    const permissionById = new Map(permissions.map((permission) => [permission.id, permission]));
    const permissionsByRole = new Map<bigint, typeof permissions>();

    for (const assignment of assignments) {
      const permission = permissionById.get(assignment.permissionId);
      if (!permission) continue;
      const rolePermissions = permissionsByRole.get(assignment.roleId) ?? [];
      rolePermissions.push(permission);
      permissionsByRole.set(assignment.roleId, rolePermissions);
    }

    return roles.map((role) => ({
      id: role.id.toString(),
      storeId: role.storeId.toString(),
      code: role.code,
      name: role.name,
      permissions: permissionsByRole.get(role.id) ?? [],
    }));
  }

  async createRole(
    actorId: bigint,
    storeId: bigint,
    name: string,
    permissionCodes: PermissionCode[],
  ) {
    const uniqueCodes = [...new Set(permissionCodes)];

    return this.prisma.$transaction(async (transaction) => {
      const actorPermissions = await this.assertCanManageRoles(
        transaction,
        actorId,
        storeId,
      );
      this.assertCanGrant(actorPermissions, uniqueCodes);
      const permissions = await this.loadPermissions(transaction, uniqueCodes);

      const role = await transaction.role.create({
        data: { storeId, name: name.trim(), code: null },
      });
      await this.assignPermissions(transaction, role.id, permissions);

      return {
        id: role.id.toString(),
        storeId: role.storeId.toString(),
        code: role.code,
        name: role.name,
        permissions: permissions.map(({ code, description }) => ({ code, description })),
      };
    });
  }

  async replaceRolePermissions(
    actorId: bigint,
    storeId: bigint,
    roleId: bigint,
    permissionCodes: PermissionCode[],
  ) {
    const uniqueCodes = [...new Set(permissionCodes)];

    return this.prisma.$transaction(async (transaction) => {
      const actorPermissions = await this.assertCanManageRoles(
        transaction,
        actorId,
        storeId,
      );
      this.assertCanGrant(actorPermissions, uniqueCodes);

      const role = await transaction.role.findFirst({
        where: { id: roleId, storeId },
        select: { id: true, code: true, name: true },
      });
      if (!role) throw new NotFoundException('Role not found in this store');
      if (role.code === 'owner') {
        throw new ForbiddenException('The owner role permissions cannot be changed');
      }

      const permissions = await this.loadPermissions(transaction, uniqueCodes);
      await transaction.rolePermission.deleteMany({ where: { roleId: role.id } });
      await this.assignPermissions(transaction, role.id, permissions);

      return {
        id: role.id.toString(),
        code: role.code,
        name: role.name,
        permissions: permissions.map(({ code, description }) => ({ code, description })),
      };
    });
  }

  private async assertCanManageRoles(
    transaction: Prisma.TransactionClient,
    actorId: bigint,
    storeId: bigint,
  ) {
    const membership = await transaction.storeMember.findUnique({
      where: { userId_storeId: { userId: actorId, storeId } },
      select: { roleId: true, status: true },
    });
    if (!membership || membership.status !== 'active') {
      throw new ForbiddenException('Active store membership is required');
    }

    const permissions = await this.permissionCodesForRole(
      transaction,
      membership.roleId,
    );
    if (!permissions.has('role:manage')) {
      throw new ForbiddenException('Missing permission: role:manage');
    }
    return permissions;
  }

  private assertCanGrant(
    actorPermissions: Set<string>,
    requestedPermissions: PermissionCode[],
  ) {
    const notGranted = requestedPermissions.filter(
      (permission) => !actorPermissions.has(permission),
    );
    if (notGranted.length) {
      throw new ForbiddenException(
        `Cannot grant permissions the current user does not have: ${notGranted.join(', ')}`,
      );
    }
  }

  private async loadPermissions(
    transaction: Prisma.TransactionClient,
    codes: PermissionCode[],
  ) {
    const permissions = await transaction.permission.findMany({
      where: { code: { in: codes } },
      select: { id: true, code: true, description: true },
    });
    if (permissions.length !== codes.length) {
      throw new BadRequestException(
        'Permission catalog is not seeded. Run the database seed first.',
      );
    }
    return permissions;
  }

  private async assignPermissions(
    transaction: Prisma.TransactionClient,
    roleId: bigint,
    permissions: { id: bigint }[],
  ) {
    if (!permissions.length) return;
    await transaction.rolePermission.createMany({
      data: permissions.map(({ id }) => ({ roleId, permissionId: id })),
    });
  }

  private async permissionCodesForRole(
    client: Prisma.TransactionClient | PrismaService,
    roleId: bigint,
  ) {
    const assignments = await client.rolePermission.findMany({
      where: { roleId },
      select: { permissionId: true },
    });
    const permissions = await client.permission.findMany({
      where: { id: { in: assignments.map(({ permissionId }) => permissionId) } },
      select: { code: true },
    });
    return new Set(permissions.map(({ code }) => code));
  }
}
