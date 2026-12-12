import { describe, expect, it, jest } from '@jest/globals';
import { Prisma } from '../../generated/prisma/client';
import {
  CreateProductDto,
  createProductSchema,
} from './dto/create-product.dto';
import { ProductsService } from './products.service';

describe('ProductsService', () => {
  it('validates each variant in the product request', () => {
    const valid = createProductSchema.safeParse({
      name: 'Trà xanh',
      variants: [{ sku: 'TEA-001', baseUnitName: 'chai', price: '12000.00' }],
    });
    const invalid = createProductSchema.safeParse({
      name: 'Trà xanh',
      variants: [{ sku: '', baseUnitName: 'chai', price: '12.345' }],
    });

    expect(valid.success).toBe(true);
    expect(invalid.success).toBe(false);
  });

  it('creates variants with a base unit and zero initial inventory', async () => {
    const categoryFindFirst = jest
      .fn<(args: unknown) => Promise<{ id: bigint; name: string } | null>>()
      .mockResolvedValue({ id: 4n, name: 'Chưa phân loại' });
    const productRead = jest
      .fn<(args: unknown) => Promise<unknown>>()
      .mockResolvedValue({
        id: 10n,
        storeId: 2n,
        name: 'Trà xanh',
        description: null,
        status: 'active',
        isPublished: false,
        categories: { id: 4n, name: 'Uncategorized' },
        productVariants: [
          {
            id: 30n,
            name: 'Default',
            sku: 'TEA-001',
            costPrice: new Prisma.Decimal(0),
            status: 'active',
            inventoryLevels: [{ quantity: 0 }],
            variantAttributeValues: [],
            variantUnits: [
              {
                id: 40n,
                conversionRate: 1,
                isBase: true,
                price: new Prisma.Decimal('12000.00'),
                barcode: null,
                units: { id: 20n, name: 'chai' },
              },
            ],
          },
        ],
      });
    const variantUnitCreate = jest.fn();
    const inventoryCreate = jest.fn();
    const transaction = {
      $queryRaw: () => Promise.resolve([{ status: 'active' }]),
      category: { findFirst: categoryFindFirst },
      product: { create: () => ({ id: 10n }), findUniqueOrThrow: productRead },
      unit: {
        findMany: () => [],
        createManyAndReturn: () => [{ id: 20n, name: 'chai' }],
      },
      productVariant: {
        createManyAndReturn: () => [{ id: 30n, sku: 'TEA-001' }],
      },
      variantUnit: { createMany: variantUnitCreate },
      inventoryLevel: { createMany: inventoryCreate },
    };
    const prisma = {
      $transaction: jest.fn(async (work: (tx: unknown) => unknown) =>
        work(transaction),
      ),
    };
    const service = new ProductsService(prisma as never, {} as never);

    const result = await service.create(
      2n,
      {
        name: 'Trà xanh',
        variants: [
          {
            name: 'Mặc định',
            sku: 'TEA-001',
            baseUnitName: 'chai',
            price: '12000.00',
          },
        ],
      } as CreateProductDto,
      7n,
    );

    expect(categoryFindFirst).toHaveBeenCalledWith({
      where: { storeId: 2n, isDefault: true },
      select: { id: true },
    });
    expect(variantUnitCreate).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          conversionRate: 1,
          isBase: true,
          barcode: null,
        }),
      ],
    });
    expect(inventoryCreate).toHaveBeenCalledWith({
      data: [{ storeId: 2n, variantId: 30n, quantity: 0 }],
    });
    expect(result.variants[0]).toMatchObject({
      sku: 'TEA-001',
      inventory: 0,
      units: [{ name: 'chai', isBase: true, conversionRate: 1 }],
    });
  });

  it('rejects a category that is not in the current store', async () => {
    const productCreate = jest.fn();
    const transaction = {
      $queryRaw: () => Promise.resolve([{ status: 'active' }]),
      category: {
        findFirst: jest
          .fn<(args: unknown) => Promise<null>>()
          .mockResolvedValue(null),
      },
      product: { create: productCreate },
    };
    const prisma = {
      $transaction: jest.fn(async (work: (tx: unknown) => unknown) =>
        work(transaction),
      ),
    };
    const service = new ProductsService(prisma as never, {} as never);

    await expect(
      service.create(
        2n,
        {
          name: 'Trà xanh',
          categoryId: '99',
          variants: [
            {
              name: 'Mặc định',
              sku: 'TEA-001',
              baseUnitName: 'chai',
              price: '12000',
            },
          ],
        } as CreateProductDto,
        7n,
      ),
    ).rejects.toThrow('Category not found in this store');
    expect(productCreate).not.toHaveBeenCalled();
  });
});
