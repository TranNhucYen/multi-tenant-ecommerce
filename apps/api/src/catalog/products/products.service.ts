import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { isPrismaError, PrismaErrorCode } from '../../prisma/prisma-error';
import { PrismaService } from '../../prisma/prisma.service';
import { parsePositiveBigIntId } from '../../authorization/pipes/positive-bigint-id.pipe';
import { assertActiveStore } from '../../stores/assert-active-store';
import type {
  ProductResponse,
  ProductVariantResponse,
} from '../types/catalog-response.type';
import { CreateProductDto } from './dto/create-product.dto';

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  async setPublication(storeId: bigint, productId: bigint, isPublished: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const [product] = await tx.product.updateManyAndReturn({
        where: { id: productId, storeId },
        data: { isPublished },
        select: { id: true, isPublished: true },
      });
      if (!product) throw new NotFoundException('Product not found in this store');
      return { id: product.id.toString(), isPublished: product.isPublished };
    });
  }

  async list(storeId: bigint): Promise<ProductResponse[]> {
    const products = await this.prisma.product.findMany({
      where: { storeId },
      include: {
        categories: { select: { id: true, name: true } },
        productVariants: {
          include: {
            variantUnits: { include: { units: { select: { id: true, name: true } } } },
            inventoryLevels: { select: { quantity: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return products.map((product) => ({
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
        units: variant.variantUnits.map((variantUnit) => ({
          id: variantUnit.id.toString(),
          unitId: variantUnit.units.id.toString(),
          name: variantUnit.units.name,
          conversionRate: variantUnit.conversionRate,
          isBase: variantUnit.isBase,
          price: variantUnit.price.toString(),
          barcode: variantUnit.barcode,
        })),
      })),
    }));
  }

  async create(
    storeId: bigint,
    data: CreateProductDto,
  ): Promise<ProductResponse> {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        await assertActiveStore(transaction, storeId);
        const category = data.categoryId
          ? await transaction.category.findFirst({
              where: {
                id: parsePositiveBigIntId(data.categoryId, 'categoryId'),
                storeId,
              },
              select: { id: true, name: true },
            })
          : await transaction.category.findFirst({
              where: { storeId, isDefault: true },
              select: { id: true, name: true },
            });
        if (!category) {
          throw new NotFoundException('Category not found in this store');
        }

        const product = await transaction.product.create({
          data: {
            storeId,
            categoryId: category.id,
            name: data.name,
            description: data.description ?? null,
          },
        });

        const variants: ProductVariantResponse[] = [];
        for (const input of data.variants) {
          let unit = await transaction.unit.findFirst({
            where: {
              storeId,
              name: { equals: input.baseUnitName, mode: 'insensitive' },
            },
            select: { id: true, name: true },
          });
          if (!unit) {
            unit = await transaction.unit.create({
              data: { storeId, name: input.baseUnitName },
              select: { id: true, name: true },
            });
          }

          const variant = await transaction.productVariant.create({
            data: {
              storeId,
              productId: product.id,
              name: input.name,
              sku: input.sku,
            },
          });
          const variantUnit = await transaction.variantUnit.create({
            data: {
              storeId,
              variantId: variant.id,
              unitId: unit.id,
              conversionRate: 1,
              isBase: true,
              price: new Prisma.Decimal(input.price),
              barcode: input.barcode ?? null,
            },
          });
          await transaction.inventoryLevel.create({
            data: { storeId, variantId: variant.id, quantity: 0 },
          });

          variants.push({
            id: variant.id.toString(),
            name: variant.name,
            sku: variant.sku,
            costPrice: variant.costPrice.toString(),
            status: variant.status,
            inventory: 0,
            units: [{
              id: variantUnit.id.toString(),
              unitId: unit.id.toString(),
              name: unit.name,
              conversionRate: variantUnit.conversionRate,
              isBase: variantUnit.isBase,
              price: variantUnit.price.toString(),
              barcode: variantUnit.barcode,
            }],
          });
        }

        return {
          id: product.id.toString(),
          storeId: product.storeId.toString(),
          name: product.name,
          description: product.description,
          status: product.status,
          isPublished: product.isPublished,
          category: { id: category.id.toString(), name: category.name },
          variants,
        };
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw new ConflictException('SKU, barcode, category, or unit already exists in this store');
      }
      if (isPrismaError(error, PrismaErrorCode.ForeignKeyConstraint)) {
        throw new NotFoundException('A referenced record was not found in this store');
      }
      throw error;
    }
  }
}
