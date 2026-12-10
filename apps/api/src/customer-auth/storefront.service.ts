import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStoreStatus } from '../stores/assert-active-store';
import {
  isValidHostname,
  storeSlugSchema,
} from '../stores/storefront.validation';

@Injectable()
export class StorefrontService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async resolve(identifier: string) {
    const store = await this.findStorefront(identifier);
    assertActiveStoreStatus(store.status);
    return store;
  }

  async getPublicStatus(identifier: string) {
    const { name, slug, status } = await this.findStorefront(identifier);
    return { name, slug, status, acceptsOrders: status === 'active' };
  }

  private async findStorefront(identifier: string) {
    const hostname = identifier.trim().toLowerCase().replace(/\.$/, '');
    const isDomain = hostname.includes('.');
    const isValidIdentifier = isDomain
      ? isValidHostname(hostname)
      : storeSlugSchema.safeParse(hostname).success;
    if (!isValidIdentifier) {
      throw new NotFoundException('Storefront not found');
    }
    const select = { id: true, name: true, slug: true, status: true } as const;
    let store;
    if (isDomain) {
      const domains = await this.prisma.storeDomain.findMany({
        where: { domain: { equals: hostname, mode: 'insensitive' } },
        select: { storeId: true },
        take: 2,
      });
      if (domains.length > 1)
        throw new NotFoundException('Storefront not found');
      const domain = domains[0];
      if (domain) {
        store = await this.prisma.store.findUnique({
          where: { id: domain.storeId },
          select,
        });
      } else {
        const base = this.config
          .get<string>('STOREFRONT_BASE_DOMAIN')
          ?.trim()
          .toLowerCase()
          .replace(/\.$/, '');
        if (base && hostname.endsWith(`.${base}`)) {
          const slug = hostname.slice(0, -(base.length + 1));
          if (storeSlugSchema.safeParse(slug).success) {
            store = await this.prisma.store.findUnique({
              where: { slug },
              select,
            });
          }
        }
      }
    } else {
      store = await this.prisma.store.findUnique({
        where: { slug: hostname },
        select,
      });
    }
    if (!store) throw new NotFoundException('Storefront not found');
    return store;
  }
}
