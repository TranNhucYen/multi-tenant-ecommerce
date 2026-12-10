import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import type { Prisma, StoreStatu, UserStatu } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  PlatformAuditQueryDto,
  PlatformListQueryDto,
  SetPlatformStoreStatusDto,
  SetPlatformUserStatusDto,
} from './dto/platform-admin.dto';
import { requirePlatformManager } from './platform-admin.guard';

const userSelect = {
  id: true,
  email: true,
  fullName: true,
  type: true,
  adminRole: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

const storeSelect = {
  id: true,
  ownerId: true,
  name: true,
  slug: true,
  status: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.StoreSelect;

const pageSize = 50;

@Injectable()
export class PlatformAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async listUsers(actor: AuthenticatedUser, query: PlatformListQueryDto) {
    const role = requirePlatformManager(actor);
    const rows = await this.prisma.user.findMany({
      where: {
        id: before(query.beforeId),
        type: role === 'manager' ? 'seller' : undefined,
      },
      select: userSelect,
      orderBy: { id: 'desc' },
      take: pageSize + 1,
    });
    return {
      users: rows.slice(0, pageSize).map(toUserResponse),
      nextBeforeId: nextBeforeId(rows),
    };
  }

  async listStores(query: PlatformListQueryDto) {
    const rows = await this.prisma.store.findMany({
      where: { id: before(query.beforeId) },
      select: storeSelect,
      orderBy: { id: 'desc' },
      take: pageSize + 1,
    });
    return {
      stores: rows.slice(0, pageSize).map(toStoreResponse),
      nextBeforeId: nextBeforeId(rows),
    };
  }

  async listAuditLogs(actor: AuthenticatedUser, query: PlatformAuditQueryDto) {
    const role = requirePlatformManager(actor);
    const targetId = BigInt(query.targetId);
    if (query.targetType === 'user') {
      const user = await this.prisma.user.findUnique({
        where: { id: targetId },
        select: { type: true },
      });
      if (!user) throw new NotFoundException('User not found');
      if (role === 'manager' && user.type !== 'seller') {
        throw new ForbiddenException(
          'Managers can only inspect seller audit logs',
        );
      }
    } else {
      const store = await this.prisma.store.findUnique({
        where: { id: targetId },
        select: { id: true },
      });
      if (!store) throw new NotFoundException('Store not found');
    }
    const rows = await this.prisma.adminAuditLog.findMany({
      where: {
        id: before(query.beforeId),
        targetId,
        targetType: query.targetType,
      },
      orderBy: { id: 'desc' },
      take: pageSize + 1,
    });
    return {
      logs: rows.slice(0, pageSize).map((log) => ({
        ...log,
        id: log.id.toString(),
        adminId: log.adminId.toString(),
        targetId: log.targetId.toString(),
      })),
      nextBeforeId: nextBeforeId(rows),
    };
  }

  async setUserStatus(
    actorId: bigint,
    userId: bigint,
    data: SetPlatformUserStatusDto,
  ) {
    if (actorId === userId)
      throw new ForbiddenException('You cannot change your own account status');
    return this.prisma.$transaction(
      async (tx) => {
        const role = await lockActivePlatformManager(tx, actorId);
        const [target] = await tx.$queryRaw<{ status: UserStatu }[]>`
        SELECT status::text FROM users
        WHERE id = ${userId}
          AND (type = 'seller' OR (${role === 'super_admin'} AND type = 'admin' AND admin_role IN ('manager', 'operator')))
        FOR UPDATE
      `;
        const where = { id: userId };
        if (!target) {
          const existing = await tx.user.findUnique({
            where,
            select: { id: true },
          });
          if (!existing) throw new NotFoundException('User not found');
          throw new ForbiddenException(
            'You cannot manage this administrator account',
          );
        }
        if (target.status === data.status) {
          return toUserResponse(
            await tx.user.findUniqueOrThrow({ where, select: userSelect }),
          );
        }
        const user = await tx.user.update({
          where,
          data: { status: data.status },
          select: userSelect,
        });
        await tx.adminAuditLog.create({
          data: {
            adminId: actorId,
            action: data.status === 'locked' ? 'lock_user' : 'unlock_user',
            targetType: 'user',
            targetId: userId,
            note: data.reason,
            createdAt: user.updatedAt,
          },
        });
        return toUserResponse(user);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async setStoreStatus(
    actorId: bigint,
    storeId: bigint,
    data: SetPlatformStoreStatusDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await lockActivePlatformManager(tx, actorId);
        const [target] = await tx.$queryRaw<{ status: StoreStatu }[]>`
        SELECT status::text FROM stores WHERE id = ${storeId} FOR UPDATE
      `;
        if (!target) throw new NotFoundException('Store not found');
        const where = { id: storeId };
        if (target.status === data.status) {
          return toStoreResponse(
            await tx.store.findUniqueOrThrow({ where, select: storeSelect }),
          );
        }
        const store = await tx.store.update({
          where,
          data: { status: data.status, updatedAt: new Date() },
          select: storeSelect,
        });
        await tx.adminAuditLog.create({
          data: {
            adminId: actorId,
            action:
              data.status === 'suspended'
                ? 'suspend_store'
                : 'reactivate_store',
            targetType: 'store',
            targetId: storeId,
            note: data.reason,
            createdAt: store.updatedAt,
          },
        });
        return toStoreResponse(store);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}

async function lockActivePlatformManager(
  tx: Prisma.TransactionClient,
  actorId: bigint,
) {
  const [actor] = await tx.$queryRaw<
    (Pick<AuthenticatedUser, 'type' | 'adminRole'> & { status: UserStatu })[]
  >`
    SELECT type::text, admin_role::text AS "adminRole", status::text FROM users
    WHERE id = ${actorId} FOR SHARE
  `;
  if (!actor || actor.status !== 'active')
    throw new ForbiddenException('An active administrator is required');
  return requirePlatformManager(actor);
}

function before(id?: string) {
  return id === undefined ? undefined : { lt: BigInt(id) };
}

function nextBeforeId(rows: { id: bigint }[]) {
  return rows.length > pageSize ? rows[pageSize - 1]!.id.toString() : null;
}

function toUserResponse(
  user: Prisma.UserGetPayload<{ select: typeof userSelect }>,
) {
  return { ...user, id: user.id.toString() };
}

function toStoreResponse(
  store: Prisma.StoreGetPayload<{ select: typeof storeSelect }>,
) {
  return {
    ...store,
    id: store.id.toString(),
    ownerId: store.ownerId.toString(),
  };
}
