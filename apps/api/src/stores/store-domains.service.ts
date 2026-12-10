import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma, StoreDomain } from '../generated/prisma/client';
import { isPrismaError, PrismaErrorCode } from '../prisma/prisma-error';
import { PrismaService } from '../prisma/prisma.service';
import { lockActiveStoreForUpdate } from './assert-active-store';
import type { CreateStoreDomainDto } from './dto/store-domains.dto';
import { normalizeHostname } from './storefront.validation';

@Injectable()
export class StoreDomainsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async list(storeId: bigint) {
    const domains = await this.prisma.storeDomain.findMany({
      where: { storeId },
      orderBy: [{ isPrimary: 'desc' }, { id: 'asc' }],
    });
    return domains.map(toDomainResponse);
  }

  async create(storeId: bigint, { domain, isPrimary }: CreateStoreDomainDto) {
    const base = normalizeHostname(this.config.get<string>('STOREFRONT_BASE_DOMAIN') ?? '');
    if (base && (domain === base || domain.endsWith(`.${base}`))) {
      throw new ConflictException('This domain is reserved for platform storefronts');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        await lockActiveStoreForUpdate(tx, storeId);
        const existing = await tx.storeDomain.findFirst({
          where: { domain: { equals: domain, mode: 'insensitive' } },
          select: { id: true },
        });
        if (existing) throw new ConflictException('Domain is already in use');

        if (isPrimary) await clearPrimaryDomain(tx, storeId);
        return toDomainResponse(await tx.storeDomain.create({
          data: { storeId, domain, isPrimary },
        }));
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw new ConflictException('Domain is already in use');
      }
      throw error;
    }
  }

  async setPrimary(storeId: bigint, domainId: bigint, isPrimary: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await lockActiveStoreForUpdate(tx, storeId);
      const where = { id: domainId, storeId };
      if (!(await tx.storeDomain.findUnique({ where, select: { id: true } }))) {
        throw new NotFoundException('Domain not found in this store');
      }
      if (isPrimary) await clearPrimaryDomain(tx, storeId);
      return toDomainResponse(await tx.storeDomain.update({ where, data: { isPrimary } }));
    });
  }

  async remove(storeId: bigint, domainId: bigint) {
    await this.prisma.$transaction(async (tx) => {
      await lockActiveStoreForUpdate(tx, storeId);
      const { count } = await tx.storeDomain.deleteMany({ where: { id: domainId, storeId } });
      if (!count) throw new NotFoundException('Domain not found in this store');
    });
  }
}

function clearPrimaryDomain(tx: Prisma.TransactionClient, storeId: bigint) {
  return tx.storeDomain.updateMany({
    where: { storeId, isPrimary: true },
    data: { isPrimary: false },
  });
}

function toDomainResponse({ id, storeId, ...domain }: StoreDomain) {
  return { ...domain, id: id.toString(), storeId: storeId.toString() };
}
