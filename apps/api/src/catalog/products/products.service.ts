import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthorizationService } from '../../authorization/authorization.service';
import { Prisma } from '../../generated/prisma/client';
import { readStockTime } from '../../inventory/stock-lock';
import { isPrismaError, PrismaErrorCode } from '../../prisma/prisma-error';
import { PrismaService } from '../../prisma/prisma.service';
import { assertActiveStore } from '../../stores/assert-active-store';
import type { ProductResponse } from '../types/catalog-response.type';
import type { CreateProductDto } from './dto/create-product.dto';
import { attributeLinkSelect, toProductAttributes } from './product-attributes';
import {
  attributeOptionKey,
  findOrCreateAttributeValues,
  findOrCreateUnits,
} from './product-options';

const catalogInclude = {
  categories: { select: { id: true, name: true } },
  productVariants: {
    orderBy: { id: 'asc' },
    include: {
      variantUnits: {
        orderBy: [{ isBase: 'desc' }, { id: 'asc' }],
        include: { units: { select: { id: true, name: true } } },
      },
      inventoryLevels: { select: { quantity: true } },
      variantAttributeValues: {
        orderBy: { attributeId: 'asc' },
        select: attributeLinkSelect,
      },
    },
  },
} satisfies Prisma.ProductInclude;

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authorization: AuthorizationService,
  ) {}

  async setPublication(
    storeId: bigint,
    productId: bigint,
    isPublished: boolean,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const [product] = await tx.product.updateManyAndReturn({
        where: { id: productId, storeId },
        data: { isPublished },
        select: { id: true, isPublished: true },
      });
      if (!product)
        throw new NotFoundException('Product not found in this store');
      return { id: product.id.toString(), isPublished: product.isPublished };
    });
  }

  async list(storeId: bigint): Promise<ProductResponse[]> {
    const products = await this.prisma.product.findMany({
      where: { storeId },
      include: catalogInclude,
      orderBy: { createdAt: 'desc' },
    });
    return products.map(toProductResponse);
  }

  async create(
    storeId: bigint,
    data: CreateProductDto,
    actorId: bigint,
  ): Promise<ProductResponse> {
    const variants = data.variants.map((variant) => ({
      ...variant,
      units: [
        {
          name: variant.baseUnitName,
          price: variant.price,
          barcode: variant.barcode,
          conversionRate: 1,
          isBase: true,
        },
        ...(variant.additionalUnits ?? []).map((unit) => ({
          ...unit,
          isBase: false,
        })),
      ],
    }));
    const openingStock = variants.flatMap(({ sku, openingStock }) =>
      openingStock ? [{ sku, ...openingStock }] : [],
    );

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await assertActiveStore(tx, storeId);
          if (
            openingStock.length &&
            !(await this.authorization.hasPermissions(
              actorId,
              storeId,
              ['inventory:adjust'],
              tx,
            ))
          ) {
            throw new ForbiddenException(
              'Inventory adjustment permission is required to set opening stock',
            );
          }
          const category = await tx.category.findFirst({
            where: data.categoryId
              ? { storeId, id: BigInt(data.categoryId) }
              : { storeId, isDefault: true },
            select: { id: true },
          });
          if (!category)
            throw new NotFoundException('Category not found in this store');

          // Serialize reuse of unit and attribute names within each store.
          const lockKey = `product-options:${storeId}`;
          await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`;
          const units = await findOrCreateUnits(
            tx,
            storeId,
            variants.flatMap(({ units }) => units.map(({ name }) => name)),
          );
          const attributes = await findOrCreateAttributeValues(
            tx,
            storeId,
            variants.flatMap(({ attributes }) => attributes ?? []),
          );

          const product = await tx.product.create({
            data: {
              storeId,
              categoryId: category.id,
              name: data.name,
              description: data.description ?? null,
            },
            select: { id: true },
          });
          const createdVariants = await tx.productVariant.createManyAndReturn({
            data: variants.map(({ name, sku, openingStock }) => ({
              storeId,
              productId: product.id,
              name,
              sku,
              costPrice: openingStock?.unitCost ?? '0',
            })),
            select: { id: true, sku: true },
          });
          const variantIds = new Map(
            createdVariants.map(({ sku, id }) => [sku, id]),
          );
          await tx.variantUnit.createMany({
            data: variants.flatMap(({ sku, units: sellingUnits }) =>
              sellingUnits.map(
                ({ name, price, barcode, conversionRate, isBase }) => ({
                  storeId,
                  variantId: variantIds.get(sku)!,
                  unitId: units.get(name.toLowerCase())!,
                  price,
                  barcode: barcode ?? null,
                  conversionRate,
                  isBase,
                }),
              ),
            ),
          });
          if (attributes.size) {
            await tx.variantAttributeValue.createMany({
              data: variants.flatMap(({ sku, attributes: options }) =>
                (options ?? []).map(({ name, value }) => {
                  const option = attributes.get(
                    attributeOptionKey(name, value),
                  )!;
                  return {
                    storeId,
                    variantId: variantIds.get(sku)!,
                    attributeId: option.attributeId,
                    attributeValueId: option.id,
                  };
                }),
              ),
            });
          }
          await tx.inventoryLevel.createMany({
            data: variants.map(({ sku, openingStock }) => ({
              storeId,
              variantId: variantIds.get(sku)!,
              quantity: openingStock?.quantity ?? 0,
            })),
          });
          if (openingStock.length) {
            const createdAt = await readStockTime(tx);
            await tx.stockMovement.createMany({
              data: openingStock.map(({ sku, quantity, note }) => ({
                storeId,
                variantId: variantIds.get(sku)!,
                type: 'initial',
                quantityChange: quantity,
                quantityAfter: quantity,
                note,
                createdAt,
                createdBy: actorId,
              })),
            });
          }

          return toProductResponse(
            await tx.product.findUniqueOrThrow({
              where: { id: product.id, storeId },
              include: catalogInclude,
            }),
          );
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw new ConflictException(
          'SKU, barcode, category, or unit already exists in this store',
        );
      }
      if (isPrismaError(error, PrismaErrorCode.ForeignKeyConstraint)) {
        throw new NotFoundException(
          'A referenced record was not found in this store',
        );
      }
      throw error;
    }
  }
}

function toProductResponse(
  product: Prisma.ProductGetPayload<{ include: typeof catalogInclude }>,
): ProductResponse {
  return {
    id: product.id.toString(),
    storeId: product.storeId.toString(),
    name: product.name,
    description: product.description,
    status: product.status,
    isPublished: product.isPublished,
    category: {
      id: product.categories.id.toString(),
      name: product.categories.name,
    },
    variants: product.productVariants.map((variant) => ({
      id: variant.id.toString(),
      name: variant.name,
      sku: variant.sku,
      costPrice: variant.costPrice.toString(),
      status: variant.status,
      inventory: variant.inventoryLevels[0]?.quantity ?? 0,
      attributes: toProductAttributes(variant.variantAttributeValues),
      units: variant.variantUnits.map((unit) => ({
        id: unit.id.toString(),
        unitId: unit.units.id.toString(),
        name: unit.units.name,
        conversionRate: unit.conversionRate,
        isBase: unit.isBase,
        price: unit.price.toString(),
        barcode: unit.barcode,
      })),
    })),
  };
}
