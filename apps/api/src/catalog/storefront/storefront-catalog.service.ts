import { Injectable, NotFoundException } from '@nestjs/common';
import { StorefrontService } from '../../customer-auth/storefront.service';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  attributeLinkSelect,
  toProductAttributes,
} from '../products/product-attributes';
import type { StorefrontCatalogQueryDto } from './storefront-catalog-query.dto';

const PAGE_SIZE = 24;

const visibleVariant = {
  status: 'active',
  variantUnits: { some: { isBase: true, conversionRate: 1 } },
} satisfies Prisma.ProductVariantWhereInput;

const visibleProduct = {
  status: 'active',
  isPublished: true,
  productVariants: { some: visibleVariant },
} satisfies Prisma.ProductWhereInput;

const categorySelect = { id: true, name: true } satisfies Prisma.CategorySelect;

const productSelect = {
  id: true,
  name: true,
  description: true,
  categories: { select: categorySelect },
  productVariants: {
    where: visibleVariant,
    orderBy: { id: 'asc' },
    select: {
      id: true,
      name: true,
      inventoryLevels: { select: { quantity: true } },
      variantUnits: {
        orderBy: [{ isBase: 'desc' }, { id: 'asc' }],
        select: {
          id: true,
          price: true,
          conversionRate: true,
          isBase: true,
          units: { select: { name: true } },
        },
      },
    },
  },
} satisfies Prisma.ProductSelect;

type CatalogProduct = Prisma.ProductGetPayload<{
  select: typeof productSelect;
}>;

@Injectable()
export class StorefrontCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storefront: StorefrontService,
  ) {}

  async listCategories(identifier: string) {
    const { id: storeId } = await this.storefront.resolvePublic(identifier);
    const categories = await this.prisma.category.findMany({
      where: { storeId, products: { some: visibleProduct } },
      select: categorySelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return { items: categories.map(toCategory) };
  }

  async listProducts(identifier: string, query: StorefrontCatalogQueryDto) {
    const store = await this.resolveCatalog(identifier);
    const products = await this.prisma.product.findMany({
      where: {
        ...visibleProduct,
        storeId: store.id,
        categoryId: query.categoryId ? BigInt(query.categoryId) : undefined,
        id: query.beforeId ? { lt: BigInt(query.beforeId) } : undefined,
      },
      select: productSelect,
      orderBy: { id: 'desc' },
      take: PAGE_SIZE + 1,
    });

    const page = products.slice(0, PAGE_SIZE);
    return {
      ...store.catalog,
      items: page.map(toSummary),
      nextBeforeId:
        products.length > PAGE_SIZE ? page.at(-1)!.id.toString() : null,
    };
  }

  async getProduct(identifier: string, productId: bigint) {
    const store = await this.resolveCatalog(identifier);
    const product = await this.prisma.product.findFirst({
      where: { ...visibleProduct, id: productId, storeId: store.id },
      select: {
        ...productSelect,
        specs: true,
        productVariants: {
          ...productSelect.productVariants,
          select: {
            ...productSelect.productVariants.select,
            variantAttributeValues: {
              orderBy: { attributeId: 'asc' },
              select: attributeLinkSelect,
            },
          },
        },
      },
    });
    if (!product)
      throw new NotFoundException('Product not found in this storefront');

    return {
      ...store.catalog,
      ...toSummary(product),
      specs: product.specs,
      variants: product.productVariants.map((variant) => ({
        id: variant.id.toString(),
        name: variant.name,
        attributes: toProductAttributes(variant.variantAttributeValues),
        units: variant.variantUnits.map((unit) => ({
          variantUnitId: unit.id.toString(),
          name: unit.units.name,
          price: unit.price.toString(),
          conversionRate: unit.conversionRate,
          isBase: unit.isBase,
          inStock:
            (variant.inventoryLevels[0]?.quantity ?? 0) >= unit.conversionRate,
        })),
      })),
    };
  }

  private async resolveCatalog(identifier: string) {
    const store = await this.storefront.resolvePublic(identifier);
    const settings = await this.prisma.storeSetting.findUnique({
      where: { storeId: store.id },
      select: { currencyCode: true },
    });
    return {
      id: store.id,
      catalog: {
        currencyCode: settings?.currencyCode ?? 'VND',
        acceptsOrders: store.status === 'active',
      },
    };
  }
}

function toCategory(category: { id: bigint; name: string }) {
  return { id: category.id.toString(), name: category.name };
}

function toSummary(product: CatalogProduct) {
  let startingPrice: Prisma.Decimal | undefined;
  let inStock = false;

  for (const variant of product.productVariants) {
    const stock = variant.inventoryLevels[0]?.quantity ?? 0;
    for (const { price, conversionRate } of variant.variantUnits) {
      if (!startingPrice || price.lessThan(startingPrice))
        startingPrice = price;
      inStock ||= stock >= conversionRate;
    }
  }

  return {
    id: product.id.toString(),
    name: product.name,
    description: product.description,
    category: toCategory(product.categories),
    startingPrice: startingPrice?.toString() ?? null,
    inStock,
  };
}
