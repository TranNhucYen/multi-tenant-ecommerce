import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Injectable,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { PERMISSIONS } from '../authorization/permission-catalog';
import { CreateStoreDto } from './dto/create-store.dto';

@Injectable()
export class StoresService {
  constructor(private readonly prisma: PrismaService) {}

  async create(user: AuthenticatedUser, data: CreateStoreDto) {
    if (user.type !== 'seller') {
      throw new ForbiddenException('Only sellers can create stores');
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const store = await transaction.store.create({
          data: {
            ownerId: user.id,
            name: data.name,
            slug: data.slug,
            description: data.description || null,
            phone: data.phone || null,
            email: data.email?.trim().toLowerCase() ?? null,
            address: data.address || null,
            taxCode: data.taxCode || null,
          },
        });

        const settings = await transaction.storeSetting.create({
          data: { storeId: store.id },
        });

        const role = await transaction.role.create({
          data: {
            storeId: store.id,
            code: 'owner',
            name: 'Chủ cửa hàng',
          },
        });

        const permissionCodes = Object.keys(PERMISSIONS);
        const permissions = await transaction.permission.findMany({
          where: { code: { in: permissionCodes } },
          select: { id: true },
        });

        if (permissions.length !== permissionCodes.length) {
          throw new InternalServerErrorException(
            'Permission catalog is not seeded. Run the database seed first.',
          );
        }

        await transaction.rolePermission.createMany({
          data: permissions.map(({ id }) => ({ roleId: role.id, permissionId: id })),
        });

        await transaction.storeMember.create({
          data: { userId: user.id, storeId: store.id, roleId: role.id },
        });

        return {
          ...store,
          id: store.id.toString(),
          ownerId: store.ownerId.toString(),
          settings,
          role: { id: role.id.toString(), code: role.code, name: role.name },
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Store slug is already in use');
      }

      throw error;
    }
  }

  async findMine(user: AuthenticatedUser) {
    if (user.type !== 'seller') {
      throw new ForbiddenException('Only sellers can access stores');
    }

    const memberships = await this.prisma.storeMember.findMany({
      where: { userId: user.id, status: 'active' },
      include: { roles: true },
      orderBy: { createdAt: 'asc' },
    });

    const stores = await this.prisma.store.findMany({
      where: { id: { in: memberships.map(({ storeId }) => storeId) } },
      orderBy: { createdAt: 'asc' },
    });
    const roleByStoreId = new Map(
      memberships.map(({ roles, storeId }) => [storeId.toString(), roles]),
    );

    return stores.map((store) => {
      const role = roleByStoreId.get(store.id.toString());

      return {
        ...store,
        id: store.id.toString(),
        ownerId: store.ownerId.toString(),
        role: role
          ? { id: role.id.toString(), code: role.code, name: role.name }
          : null,
      };
    });
  }
}
