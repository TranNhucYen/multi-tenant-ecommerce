import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type StoreStatu } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStoreStatus } from '../stores/assert-active-store';
import { PERMISSIONS, type PermissionCode } from './permission-catalog';

type Transaction = Prisma.TransactionClient;

interface MemberOverride {
  userId: bigint;
  roleId: bigint;
  status: 'active' | 'inactive';
}

interface ActiveManagerOverrides {
  member?: MemberOverride;
  rolePermissions?: { roleId: bigint; hasRoleManage: boolean };
}

@Injectable()
export class AuthorizationService {
  constructor(private readonly prisma: PrismaService) {}

  async hasPermissions(
    userId: bigint,
    storeId: bigint,
    requiredPermissions: PermissionCode[],
    client: Transaction | PrismaService = this.prisma,
  ): Promise<boolean> {
    const membership = await client.storeMember.findUnique({
      where: { userId_storeId: { userId, storeId } },
      select: { status: true, roleId: true },
    });
    if (!membership || membership.status !== 'active') return false;

    const granted = await this.permissionCodesForRole(
      client,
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
      permissions: (permissionsByRole.get(role.id) ?? []).map((permission) => ({
        ...permission,
        id: permission.id.toString(),
      })),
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
      await this.lockStore(transaction, storeId);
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
      return this.roleResponse(role, permissions);
    });
  }

  async updateRoleName(
    actorId: bigint,
    storeId: bigint,
    roleId: bigint,
    name: string,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      await this.lockStore(transaction, storeId);
      await this.assertCanManageRoles(transaction, actorId, storeId);
      const role = await this.findRole(transaction, storeId, roleId);
      if (role.code === 'owner') {
        throw new ForbiddenException('The owner role cannot be renamed');
      }
      const updated = await transaction.role.update({
        where: { id: role.id },
        data: { name: name.trim() },
      });
      return {
        id: updated.id.toString(),
        storeId: updated.storeId.toString(),
        code: updated.code,
        name: updated.name,
      };
    });
  }

  async deleteRole(actorId: bigint, storeId: bigint, roleId: bigint) {
    return this.prisma.$transaction(async (transaction) => {
      await this.lockStore(transaction, storeId);
      await this.assertCanManageRoles(transaction, actorId, storeId);
      const role = await this.findRole(transaction, storeId, roleId);
      if (role.code === 'owner') {
        throw new ForbiddenException('The owner role cannot be deleted');
      }

      const memberCount = await transaction.storeMember.count({
        where: { storeId, roleId: role.id },
      });
      if (memberCount > 0) {
        throw new ConflictException('A role assigned to members cannot be deleted');
      }

      await transaction.rolePermission.deleteMany({ where: { roleId: role.id } });
      await transaction.role.delete({ where: { id: role.id } });
      return { id: role.id.toString(), deleted: true };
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
      await this.lockStore(transaction, storeId);
      const actorPermissions = await this.assertCanManageRoles(
        transaction,
        actorId,
        storeId,
      );
      this.assertCanGrant(actorPermissions, uniqueCodes);

      const role = await this.findRole(transaction, storeId, roleId);
      if (role.code === 'owner') {
        throw new ForbiddenException('The owner role permissions cannot be changed');
      }

      const permissions = await this.loadPermissions(transaction, uniqueCodes);
      await this.assertActiveRoleManagerRemains(transaction, storeId, {
        rolePermissions: {
          roleId: role.id,
          hasRoleManage: uniqueCodes.includes('role:manage'),
        },
      });

      await transaction.rolePermission.deleteMany({ where: { roleId: role.id } });
      await this.assignPermissions(transaction, role.id, permissions);
      return this.roleResponse(role, permissions);
    });
  }

  async listMembers(storeId: bigint) {
    const memberships = await this.prisma.storeMember.findMany({
      where: { storeId },
      include: { roles: true },
      orderBy: { createdAt: 'asc' },
    });
    const users = await this.prisma.user.findMany({
      where: { id: { in: memberships.map(({ userId }) => userId) } },
      select: { id: true, email: true, fullName: true, phone: true, status: true },
    });
    const userById = new Map(users.map((user) => [user.id, user]));

    return memberships.flatMap((membership) => {
      const user = userById.get(membership.userId);
      if (!user) return [];
      return [{
        user: { ...user, id: user.id.toString() },
        storeId: membership.storeId.toString(),
        status: membership.status,
        role: {
          id: membership.roles.id.toString(),
          code: membership.roles.code,
          name: membership.roles.name,
        },
        createdAt: membership.createdAt,
        updatedAt: membership.updatedAt,
      }];
    });
  }

  async addMember(
    actorId: bigint,
    storeId: bigint,
    userId: bigint,
    roleId: bigint,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      await this.lockStore(transaction, storeId);
      const actorPermissions = await this.assertHasStorePermission(
        transaction,
        actorId,
        storeId,
        'staff:manage',
      );
      await this.assertEligibleUser(transaction, userId);
      const role = await this.findRole(transaction, storeId, roleId);
      if (role.code === 'owner') {
        throw new ForbiddenException('The owner role cannot be assigned to staff');
      }
      const rolePermissions = await this.permissionCodesForRole(transaction, role.id);
      this.assertCanGrant(actorPermissions, [...rolePermissions]);

      const existing = await transaction.storeMember.findUnique({
        where: { userId_storeId: { userId, storeId } },
      });
      if (existing) {
        throw new ConflictException('This user is already a member; reactivate or update the membership');
      }

      const member = await transaction.storeMember.create({
        data: { userId, storeId, roleId: role.id },
      });
      return {
        userId: member.userId.toString(),
        storeId: member.storeId.toString(),
        roleId: member.roleId.toString(),
        status: member.status,
      };
    });
  }

  async changeMemberRole(
    actorId: bigint,
    storeId: bigint,
    userId: bigint,
    roleId: bigint,
  ) {
    return this.prisma.$transaction(async (transaction) => {
      await this.lockStore(transaction, storeId);
      const actorPermissions = await this.assertHasStorePermission(
        transaction,
        actorId,
        storeId,
        'staff:manage',
      );
      const membership = await this.findMembership(transaction, storeId, userId);
      await this.assertNotOwner(transaction, storeId, userId, membership.roleId);
      const role = await this.findRole(transaction, storeId, roleId);
      if (role.code === 'owner') {
        throw new ForbiddenException('The owner role cannot be assigned to staff');
      }
      const rolePermissions = await this.permissionCodesForRole(transaction, role.id);
      this.assertCanGrant(actorPermissions, [...rolePermissions]);

      await this.assertActiveRoleManagerRemains(transaction, storeId, {
        member: { userId, roleId: role.id, status: membership.status },
      });
      const updated = await transaction.storeMember.update({
        where: { userId_storeId: { userId, storeId } },
        data: { roleId: role.id },
      });
      return {
        userId: updated.userId.toString(),
        storeId: updated.storeId.toString(),
        roleId: updated.roleId.toString(),
        status: updated.status,
      };
    });
  }

  async changeMemberStatus(
    actorId: bigint,
    storeId: bigint,
    userId: bigint,
    status: 'active' | 'inactive',
  ) {
    return this.prisma.$transaction(async (transaction) => {
      await this.lockStore(transaction, storeId);
      await this.assertHasStorePermission(
        transaction,
        actorId,
        storeId,
        'staff:manage',
      );
      const membership = await this.findMembership(transaction, storeId, userId);
      await this.assertNotOwner(transaction, storeId, userId, membership.roleId);
      if (status === 'active') await this.assertEligibleUser(transaction, userId);

      await this.assertActiveRoleManagerRemains(transaction, storeId, {
        member: { userId, roleId: membership.roleId, status },
      });
      const updated = await transaction.storeMember.update({
        where: { userId_storeId: { userId, storeId } },
        data: { status },
      });
      return {
        userId: updated.userId.toString(),
        storeId: updated.storeId.toString(),
        roleId: updated.roleId.toString(),
        status: updated.status,
      };
    });
  }

  private async assertCanManageRoles(
    transaction: Transaction,
    actorId: bigint,
    storeId: bigint,
  ) {
    return this.assertHasStorePermission(
      transaction,
      actorId,
      storeId,
      'role:manage',
    );
  }

  private async assertHasStorePermission(
    transaction: Transaction,
    actorId: bigint,
    storeId: bigint,
    requiredPermission: PermissionCode,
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
    if (!permissions.has(requiredPermission)) {
      throw new ForbiddenException(`Missing permission: ${requiredPermission}`);
    }
    return permissions;
  }

  private assertCanGrant(
    actorPermissions: Set<string>,
    requestedPermissions: readonly string[],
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

  private async assertEligibleUser(transaction: Transaction, userId: bigint) {
    const user = await transaction.user.findUnique({
      where: { id: userId },
      select: { type: true, status: true },
    });
    if (!user || user.type !== 'seller' || user.status !== 'active') {
      throw new NotFoundException('An active seller account is required');
    }
  }

  private async findMembership(
    transaction: Transaction,
    storeId: bigint,
    userId: bigint,
  ) {
    const membership = await transaction.storeMember.findUnique({
      where: { userId_storeId: { userId, storeId } },
      select: { roleId: true, status: true },
    });
    if (!membership) throw new NotFoundException('Store member not found');
    return membership;
  }

  private async assertNotOwner(
    transaction: Transaction,
    storeId: bigint,
    userId: bigint,
    roleId: bigint,
  ) {
    const [store, role] = await Promise.all([
      transaction.store.findUnique({ where: { id: storeId }, select: { ownerId: true } }),
      transaction.role.findUnique({ where: { id: roleId }, select: { code: true } }),
    ]);
    if (store?.ownerId === userId || role?.code === 'owner') {
      throw new ForbiddenException('The store owner membership cannot be changed');
    }
  }

  private async assertActiveRoleManagerRemains(
    transaction: Transaction,
    storeId: bigint,
    overrides: ActiveManagerOverrides = {},
  ) {
    const memberships = await transaction.storeMember.findMany({
      where: { storeId, status: 'active' },
      select: { userId: true, roleId: true },
    });
    const effectiveMemberships = new Map(
      memberships.map(({ userId, roleId }) => [userId, roleId]),
    );
    if (overrides.member) {
      if (overrides.member.status === 'active') {
        effectiveMemberships.set(overrides.member.userId, overrides.member.roleId);
      } else {
        effectiveMemberships.delete(overrides.member.userId);
      }
    }

    const roleIds = [...new Set(effectiveMemberships.values())];
    const assignments = roleIds.length
      ? await transaction.rolePermission.findMany({
          where: { roleId: { in: roleIds } },
          select: { roleId: true, permissionId: true },
        })
      : [];
    const managePermission = await transaction.permission.findUnique({
      where: { code: 'role:manage' },
      select: { id: true },
    });
    const rolesWithManage = new Set(
      managePermission
        ? assignments
            .filter(({ permissionId }) => permissionId === managePermission.id)
            .map(({ roleId }) => roleId)
        : [],
    );
    if (overrides.rolePermissions) {
      if (overrides.rolePermissions.hasRoleManage) {
        rolesWithManage.add(overrides.rolePermissions.roleId);
      } else {
        rolesWithManage.delete(overrides.rolePermissions.roleId);
      }
    }

    const managerCount = [...effectiveMemberships.values()].filter((roleId) =>
      rolesWithManage.has(roleId),
    ).length;
    if (managerCount === 0) {
      throw new ConflictException(
        'The store must keep at least one active member with role:manage',
      );
    }
  }

  private async findRole(transaction: Transaction, storeId: bigint, roleId: bigint) {
    const role = await transaction.role.findFirst({
      where: { id: roleId, storeId },
      select: { id: true, storeId: true, code: true, name: true },
    });
    if (!role) throw new NotFoundException('Role not found in this store');
    return role;
  }

  private async lockStore(transaction: Transaction, storeId: bigint) {
    const [store] = await transaction.$queryRaw<{ status: StoreStatu }[]>(
      Prisma.sql`SELECT status::text FROM stores WHERE id = ${storeId} FOR UPDATE`,
    );
    if (!store) throw new NotFoundException('Store not found');
    assertActiveStoreStatus(store.status);
  }

  private async loadPermissions(transaction: Transaction, codes: PermissionCode[]) {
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
    transaction: Transaction,
    roleId: bigint,
    permissions: { id: bigint }[],
  ) {
    if (!permissions.length) return;
    await transaction.rolePermission.createMany({
      data: permissions.map(({ id }) => ({ roleId, permissionId: id })),
    });
  }

  private roleResponse(
    role: { id: bigint; storeId: bigint; code: string | null; name: string },
    permissions: { code: string; description: string | null }[],
  ) {
    return {
      id: role.id.toString(),
      storeId: role.storeId.toString(),
      code: role.code,
      name: role.name,
      permissions: permissions.map(({ code, description }) => ({ code, description })),
    };
  }

  private async permissionCodesForRole(
    client: Transaction | PrismaService,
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
