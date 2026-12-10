import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isPrismaError, PrismaErrorCode } from '../prisma/prisma-error';
import { PrismaService } from '../prisma/prisma.service';
import { SELF_DELIVERY_NAME } from '../shipping/shipping.constants';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { PERMISSIONS } from '../authorization/permission-catalog';
import { DEFAULT_ROLE_PRESETS } from '../authorization/role-presets';
import { CreateStoreDto } from './dto/create-store.dto';
import { UpdateStoreSettingsDto } from './dto/update-store-settings.dto';
import { assertActiveStore } from './assert-active-store';
import { listActivePaymentMethods } from './assert-active-payment-method';
import type { CreatePaymentMethodDto } from './dto/create-payment-method.dto';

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
        await transaction.shippingCarrier.create({
          data: { storeId: store.id, name: SELF_DELIVERY_NAME },
        });
        await transaction.category.create({
          data: {
            storeId: store.id,
            name: 'Chưa phân loại',
            isDefault: true,
          },
        });
        const defaultCustomerGroup = await transaction.customerGroup.create({
          data: { storeId: store.id, name: 'Khách lẻ', isDefault: true },
        });
        await transaction.customer.create({
          data: {
            storeId: store.id,
            customerGroupId: defaultCustomerGroup.id,
            fullName: 'Khách lẻ',
            isDefault: true,
          },
        });

        const permissionCodes = Object.keys(PERMISSIONS);
        const permissions = await transaction.permission.findMany({
          where: { code: { in: permissionCodes } },
          select: { id: true, code: true },
        });

        if (permissions.length !== permissionCodes.length) {
          throw new InternalServerErrorException(
            'Permission catalog is not seeded. Run the database seed first.',
          );
        }

        const permissionIdByCode = new Map(
          permissions.map(({ id, code }) => [code, id]),
        );
        const roles: Array<{ id: bigint; code: string | null; name: string }> = [];
        for (const preset of DEFAULT_ROLE_PRESETS) {
          const role = await transaction.role.create({
            data: { storeId: store.id, code: preset.code, name: preset.name },
          });
          roles.push(role);
          const assignments = preset.permissions.map((code) => {
            const permissionId = permissionIdByCode.get(code);
            if (!permissionId) {
              throw new InternalServerErrorException(
                `Permission ${code} is missing from the database catalog.`,
              );
            }
            return { roleId: role.id, permissionId };
          });
          await transaction.rolePermission.createMany({ data: assignments });
        }

        const ownerRole = roles.find(({ code }) => code === 'owner');
        if (!ownerRole) {
          throw new InternalServerErrorException('Owner role preset is missing.');
        }

        await transaction.storeMember.create({
          data: { userId: user.id, storeId: store.id, roleId: ownerRole.id },
        });

        return {
          ...store,
          id: store.id.toString(),
          ownerId: store.ownerId.toString(),
          settings: { ...settings, storeId: settings.storeId.toString() },
          role: {
            id: ownerRole.id.toString(),
            code: ownerRole.code,
            name: ownerRole.name,
          },
          roles: roles.map((role) => ({
            id: role.id.toString(),
            code: role.code,
            name: role.name,
          })),
        };
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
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

  async listPaymentMethods(storeId: bigint) {
    return listActivePaymentMethods(this.prisma, storeId);
  }

  async createPaymentMethod(storeId: bigint, data: CreatePaymentMethodDto) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const method = await tx.paymentMethod.create({
        data: { storeId, name: data.name, type: data.type },
        select: { id: true, name: true, type: true },
      });
      return { ...method, id: method.id.toString() };
    });
  }

  async listManagedPaymentMethods(storeId: bigint) {
    const methods = await this.prisma.paymentMethod.findMany({
      where: { storeId },
      select: { id: true, name: true, type: true, isActive: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return methods.map((method) => ({ ...method, id: method.id.toString() }));
  }

  async setPaymentMethodStatus(storeId: bigint, methodId: bigint, isActive: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const [method] = await tx.paymentMethod.updateManyAndReturn({
        where: { storeId, id: methodId },
        data: { isActive },
        select: { id: true, name: true, type: true, isActive: true },
      });
      if (!method) throw new NotFoundException('Payment method not found in this store');
      return { ...method, id: method.id.toString() };
    });
  }

  async getSettings(storeId: bigint) {
    const settings = await this.prisma.storeSetting.findUnique({
      where: { storeId },
    });
    if (!settings) {
      throw new InternalServerErrorException(
        'Store settings are missing for this store.',
      );
    }
    return { ...settings, storeId: settings.storeId.toString() };
  }

  async updateSettings(
    storeId: bigint,
    data: UpdateStoreSettingsDto,
  ) {
    try {
      const settings = await this.prisma.$transaction(async (tx) => {
        await assertActiveStore(tx, storeId);
        return tx.storeSetting.update({ where: { storeId }, data });
      });
      return { ...settings, storeId: settings.storeId.toString() };
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.RecordNotFound)) {
        throw new InternalServerErrorException(
          'Store settings are missing for this store.',
        );
      }
      throw error;
    }
  }
}
