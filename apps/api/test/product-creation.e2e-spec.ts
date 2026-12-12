import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { CatalogModule } from '../src/catalog/catalog.module';
import { OrdersModule } from '../src/orders/orders.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const secret = 'product-creation-test-access-key';
const permissionCodes = [
  'product:create',
  'product:view',
  'product:update',
  'inventory:adjust',
  'order:create',
];

describeWithDatabase('Product creation (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;
  let permissions: { id: bigint; code: string }[];

  beforeAll(async () => {
    database = await openTestDatabase();
    permissions = await database.prisma.permission.createManyAndReturn({
      data: permissionCodes.map((code) => ({ code })),
      select: { id: true, code: true },
    });
    const module = await Test.createTestingModule({
      imports: [
        CatalogModule,
        OrdersModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [() => ({ JWT_ACCESS_SECRET: secret })],
        }),
      ],
    })
      .overrideProvider(PrismaService)
      .useValue(database.prisma)
      .compile();
    app = module.createNestApplication<INestApplication<Server>>();
    app.useGlobalPipes(new ZodValidationPipe());
    await app.init();
  }, 20_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await database?.close();
    }
  }, 20_000);

  function api() {
    return request(app.getHttpServer());
  }

  async function shop(canAdjust = true) {
    const { prisma } = database;
    const { storeId, actorId, productId, shoppers } =
      await seedCheckout(prisma);
    const { slug } = await prisma.store.findUniqueOrThrow({
      where: { id: storeId },
    });
    const { categoryId } = await prisma.product.findUniqueOrThrow({
      where: { id: productId },
    });
    await prisma.category.update({
      where: { id: categoryId },
      data: { isDefault: true },
    });
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: { userId_storeId: { userId: actorId, storeId } },
    });
    await prisma.rolePermission.createMany({
      data: permissions
        .filter(({ code }) => canAdjust || code !== 'inventory:adjust')
        .map(({ id }) => ({ roleId, permissionId: id })),
    });
    const token = new JwtService().sign(
      { sub: actorId.toString(), type: 'access' },
      { secret },
    );
    return {
      storeId,
      actorId,
      slug,
      route: `/stores/${storeId}/products`,
      auth: { Authorization: `Bearer ${token}` },
      shoppers,
    };
  }

  function base(sku: string) {
    return { sku, baseUnitName: 'Bottle', price: '12000' };
  }

  it('creates variants, conversion units and opening stock, then sells in the converted unit', async () => {
    const { prisma } = database;
    const store = await shop();
    const response = await api()
      .post(store.route)
      .set(store.auth)
      .send({
        name: 'Sparkling water',
        variants: [
          {
            ...base('WATER-LIME'),
            name: 'Lime',
            barcode: 'LIME-BOTTLE',
            additionalUnits: [
              {
                name: 'Case',
                conversionRate: 24,
                price: '240000',
                barcode: 'LIME-CASE',
              },
            ],
            attributes: [
              { name: 'Flavor', value: 'Lime' },
              { name: 'Volume', value: '330 ml' },
            ],
            openingStock: {
              quantity: 70,
              unitCost: '7500',
              note: 'Opening count',
            },
          },
          {
            ...base('WATER-LEMON'),
            name: 'Lemon',
            baseUnitName: 'bottle',
            attributes: [
              { name: 'flavor', value: 'Lemon' },
              { name: 'volume', value: '330 ML' },
            ],
          },
        ],
      })
      .expect(201);
    const [lime, lemon] = response.body.variants;
    expect(lime).toMatchObject({
      sku: 'WATER-LIME',
      inventory: 70,
      costPrice: '7500',
      units: [
        {
          name: 'Bottle',
          isBase: true,
          conversionRate: 1,
          price: '12000',
          barcode: 'LIME-BOTTLE',
        },
        {
          name: 'Case',
          isBase: false,
          conversionRate: 24,
          price: '240000',
          barcode: 'LIME-CASE',
        },
      ],
      attributes: [
        { name: 'Flavor', value: 'Lime' },
        { name: 'Volume', value: '330 ml' },
      ],
    });
    expect(lemon).toMatchObject({
      sku: 'WATER-LEMON',
      inventory: 0,
      costPrice: '0',
    });
    expect(lemon.units[0].unitId).toBe(lime.units[0].unitId);
    expect(lemon.attributes[1]).toEqual(lime.attributes[1]);
    expect(lemon.attributes[0].attributeId).toBe(
      lime.attributes[0].attributeId,
    );
    expect(
      await prisma.stockMovement.findMany({
        where: { storeId: store.storeId },
      }),
    ).toEqual([
      expect.objectContaining({
        variantId: BigInt(lime.id),
        type: 'initial',
        quantityChange: 70,
        quantityAfter: 70,
        createdBy: store.actorId,
        note: 'Opening count',
      }),
    ]);
    const privateCatalog = await api()
      .get(store.route)
      .set(store.auth)
      .expect(200);
    expect(privateCatalog.body).toContainEqual(response.body);
    await api()
      .patch(`${store.route}/${response.body.id}/publication`)
      .set(store.auth)
      .send({ isPublished: true })
      .expect(200);
    const publicProduct = await api()
      .get(`/storefront/${store.slug}/products/${response.body.id}`)
      .expect(200);
    expect(publicProduct.body.variants[0]).toMatchObject({
      attributes: lime.attributes,
      units: [
        expect.objectContaining({ variantUnitId: lime.units[0].id }),
        expect.objectContaining({
          variantUnitId: lime.units[1].id,
          conversionRate: 24,
          inStock: true,
        }),
      ],
    });

    const order = await api()
      .post(`/stores/${store.storeId}/orders/manual`)
      .set(store.auth)
      .send({
        requestId: randomUUID(),
        customerId: store.shoppers[0].customerId.toString(),
        items: [{ variantUnitId: lime.units[1].id, quantity: 2 }],
      })
      .expect(201);
    expect(order.body.orderItems[0]).toMatchObject({
      unitPrice: '240000',
      conversionRate: 24,
      baseQuantity: 48,
      unitCost: '180000',
    });
    expect(
      await prisma.inventoryLevel.findUnique({
        where: { variantId: BigInt(lime.id) },
      }),
    ).toMatchObject({ quantity: 22 });
  });

  it('reuses existing case-insensitive unit and attribute options during concurrent product creation', async () => {
    const { prisma } = database;
    const store = await shop();
    const attribute = await prisma.attribute.create({
      data: { storeId: store.storeId, name: 'Finish' },
    });
    const value = await prisma.attributeValue.create({
      data: {
        storeId: store.storeId,
        attributeId: attribute.id,
        value: 'Matte',
      },
    });
    const [first, second] = await Promise.all([
      api()
        .post(store.route)
        .set(store.auth)
        .send({
          name: 'One',
          variants: [
            {
              ...base('ONE'),
              attributes: [{ name: 'finish', value: 'MATTE' }],
            },
          ],
        })
        .expect(201),
      api()
        .post(store.route)
        .set(store.auth)
        .send({
          name: 'Two',
          variants: [
            {
              ...base('TWO'),
              baseUnitName: 'bottle',
              attributes: [{ name: 'FINISH', value: 'matte' }],
            },
          ],
        })
        .expect(201),
    ]);
    expect(first.body.variants[0].units[0].unitId).toBe(
      second.body.variants[0].units[0].unitId,
    );
    expect(first.body.variants[0].attributes).toEqual([
      {
        attributeId: attribute.id.toString(),
        valueId: value.id.toString(),
        name: 'Finish',
        value: 'Matte',
      },
    ]);
    expect(second.body.variants[0].attributes).toEqual(
      first.body.variants[0].attributes,
    );
  });

  it('excludes variants without a base unit from the public catalog and checkout', async () => {
    const { prisma } = database;
    const store = await shop();
    const unit = store.shoppers[0];
    const { productId } = await prisma.productVariant.findUniqueOrThrow({
      where: { id: unit.variantId },
      select: { productId: true },
    });
    await prisma.variantUnit.update({
      where: { id: unit.variantUnitId },
      data: { isBase: false },
    });
    const publicProduct = await api()
      .get(`/storefront/${store.slug}/products/${productId}`)
      .expect(200);
    expect(
      publicProduct.body.variants.map(({ id }: { id: string }) => id),
    ).toEqual([store.shoppers[1].variantId.toString()]);
    await api()
      .post(`/stores/${store.storeId}/orders/manual`)
      .set(store.auth)
      .send({
        requestId: randomUUID(),
        customerId: unit.customerId.toString(),
        items: [{ variantUnitId: unit.variantUnitId.toString(), quantity: 1 }],
      })
      .expect(409);
  });

  it('requires inventory permission, validates options, and rolls back a conflicting product', async () => {
    const { prisma } = database;
    const store = await shop(false);
    const variant = base('VALID');

    await api()
      .post(store.route)
      .set(store.auth)
      .send({
        name: 'No permission',
        variants: [
          { ...variant, openingStock: { quantity: 10, unitCost: '50' } },
        ],
      })
      .expect(403);
    await api()
      .post(store.route)
      .set(store.auth)
      .send({
        name: 'Duplicate units',
        variants: [
          {
            ...variant,
            additionalUnits: [
              { name: 'bottle', conversionRate: 6, price: '20' },
            ],
          },
        ],
      })
      .expect(400);
    await api()
      .post(store.route)
      .set(store.auth)
      .send({
        name: 'Duplicate attributes',
        variants: [
          {
            ...variant,
            attributes: [
              { name: 'Color', value: 'One' },
              { name: 'color', value: 'Two' },
            ],
          },
        ],
      })
      .expect(400);
    await api()
      .post(store.route)
      .set(store.auth)
      .send({
        name: 'Invalid rate',
        variants: [
          {
            ...variant,
            additionalUnits: [{ name: 'Pack', conversionRate: 0, price: '20' }],
          },
        ],
      })
      .expect(400);

    await api()
      .post(store.route)
      .set(store.auth)
      .send({ name: 'Valid', variants: [{ ...variant, barcode: 'DUPLICATE' }] })
      .expect(201);
    await api()
      .post(store.route)
      .set(store.auth)
      .send({
        name: 'Rollback',
        variants: [
          {
            ...base('ROLLBACK'),
            baseUnitName: 'Rollback unit',
            barcode: 'DUPLICATE',
            attributes: [{ name: 'Rollback attribute', value: 'A' }],
          },
        ],
      })
      .expect(409);
    expect(
      await prisma.product.count({ where: { storeId: store.storeId } }),
    ).toBe(2);
    expect(
      await prisma.unit.count({
        where: { storeId: store.storeId, name: 'Rollback unit' },
      }),
    ).toBe(0);
    expect(
      await prisma.attribute.count({ where: { storeId: store.storeId } }),
    ).toBe(0);
    expect(
      await prisma.stockMovement.count({ where: { storeId: store.storeId } }),
    ).toBe(0);
  });
});
