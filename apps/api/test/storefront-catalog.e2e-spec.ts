import type { Server } from 'node:http';
import { afterAll, beforeAll, expect, it } from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ZodValidationPipe } from 'nestjs-zod';
import request from 'supertest';
import { CatalogModule } from '../src/catalog/catalog.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  describeWithDatabase,
  openTestDatabase,
} from './postgres-test-database';
import { seedCheckout } from './promotion-test-database';

const accessSecret = 'storefront-catalog-test-secret';

describeWithDatabase('Public storefront catalog (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openTestDatabase>>;
  let app: INestApplication<Server>;

  beforeAll(async () => {
    database = await openTestDatabase();
    const module = await Test.createTestingModule({
      imports: [
        CatalogModule,
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          skipProcessEnv: true,
          load: [
            () => ({
              JWT_ACCESS_SECRET: accessSecret,
              STOREFRONT_BASE_DOMAIN: 'shops.example.test',
            }),
          ],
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

  async function fixture() {
    const { prisma } = database;
    const seed = await seedCheckout(prisma);
    const { slug } = await prisma.store.findUniqueOrThrow({
      where: { id: seed.storeId },
    });
    const { categoryId } = await prisma.product.findUniqueOrThrow({
      where: { id: seed.productId },
    });
    return { ...seed, slug, categoryId, route: `/storefront/${slug}` };
  }

  it('limits catalog reads to active, published products and valid units within the storefront', async () => {
    const { prisma } = database;
    const shop = await fixture();
    const otherShop = await fixture();
    const [visible, hidden] = shop.shoppers;
    await prisma.productVariant.update({
      where: { id: hidden.variantId },
      data: { status: 'hidden', costPrice: 42 },
    });
    await prisma.variantUnit.update({
      where: { id: hidden.variantUnitId },
      data: { price: 1 },
    });
    const bundle = await prisma.unit.create({
      data: { storeId: shop.storeId, name: 'Bundle' },
    });
    const bundleUnit = await prisma.variantUnit.create({
      data: {
        storeId: shop.storeId,
        variantId: visible.variantId,
        unitId: bundle.id,
        conversionRate: 12,
        price: 900_000,
      },
    });
    const emptyCategory = await prisma.category.create({
      data: { storeId: shop.storeId, name: 'Unlisted' },
    });
    await prisma.product.createMany({
      data: [
        { storeId: shop.storeId, categoryId: emptyCategory.id, name: 'Draft' },
        {
          storeId: shop.storeId,
          categoryId: emptyCategory.id,
          name: 'Hidden',
          status: 'hidden',
          isPublished: true,
        },
        {
          storeId: shop.storeId,
          categoryId: emptyCategory.id,
          name: 'No units',
          isPublished: true,
        },
      ],
    });
    const custom = 'catalog.example.test';
    await prisma.storeDomain.create({
      data: { domain: custom, storeId: shop.storeId },
    });

    await api()
      .get(`${shop.route}/categories`)
      .expect(200, {
        items: [{ id: shop.categoryId.toString(), name: 'Groceries' }],
      });
    const expectedSummary = {
      id: shop.productId.toString(),
      name: 'Tea',
      description: null,
      category: { id: shop.categoryId.toString(), name: 'Groceries' },
      startingPrice: '100000',
      inStock: true,
    };
    for (const path of [
      shop.route,
      `/storefront/${custom}`,
      `/storefront/${shop.slug}.shops.example.test`,
    ]) {
      await api()
        .get(`${path}/products`)
        .expect('Cache-Control', 'no-store')
        .expect(200, {
          currencyCode: 'VND',
          acceptsOrders: true,
          items: [expectedSummary],
          nextBeforeId: null,
        });
    }
    await api()
      .get(`${shop.route}/products/${shop.productId}`)
      .expect(200, {
        currencyCode: 'VND',
        acceptsOrders: true,
        ...expectedSummary,
        specs: null,
        variants: [
          {
            id: visible.variantId.toString(),
            name: 'First',
            attributes: [],
            units: [
              {
                variantUnitId: visible.variantUnitId.toString(),
                name: 'Box',
                price: '100000',
                conversionRate: 1,
                isBase: true,
                inStock: true,
              },
              {
                variantUnitId: bundleUnit.id.toString(),
                name: 'Bundle',
                price: '900000',
                conversionRate: 12,
                isBase: false,
                inStock: false,
              },
            ],
          },
        ],
      });
    await api()
      .get(`${shop.route}/products/${otherShop.productId}`)
      .expect(404);
    await api()
      .get(`${shop.route}/products`)
      .query({ categoryId: otherShop.categoryId.toString() })
      .expect(200, {
        currencyCode: 'VND',
        acceptsOrders: true,
        items: [],
        nextBeforeId: null,
      });
    await api()
      .get(`${shop.route}/products`)
      .query({ beforeId: '0' })
      .expect(400);
    await api().get('/storefront/nonexistent/products').expect(404);
  });

  it('applies the category filter and cursor without overlapping pages', async () => {
    const { prisma } = database;
    const shop = await fixture();
    const { unitId } = await prisma.variantUnit.findUniqueOrThrow({
      where: { id: shop.shoppers[0].variantUnitId },
    });
    const products = await prisma.product.createManyAndReturn({
      data: Array.from({ length: 24 }, (_, index) => ({
        name: `Tea ${index}`,
        storeId: shop.storeId,
        categoryId: shop.categoryId,
        isPublished: true,
      })),
      select: { id: true },
    });
    const variants = await prisma.productVariant.createManyAndReturn({
      data: products.map(({ id }) => ({
        storeId: shop.storeId,
        productId: id,
        name: 'Box',
        sku: `Tea-${id}`,
      })),
      select: { id: true },
    });
    await prisma.variantUnit.createMany({
      data: variants.map(({ id }) => ({
        storeId: shop.storeId,
        variantId: id,
        unitId,
        price: 10,
        isBase: true,
      })),
    });

    const filter = { categoryId: shop.categoryId.toString() };
    const first = await api()
      .get(`${shop.route}/products`)
      .query(filter)
      .expect(200);
    expect(first.body.items).toHaveLength(24);
    expect(first.body.nextBeforeId).toBe(first.body.items[23].id);
    const second = await api()
      .get(`${shop.route}/products`)
      .query({ ...filter, beforeId: first.body.nextBeforeId })
      .expect(200);
    expect(second.body.items).toEqual([
      expect.objectContaining({ id: shop.productId.toString() }),
    ]);
    expect(second.body.nextBeforeId).toBeNull();
  });

  it('publishes only through a permitted seller and keeps suspended catalogs readable', async () => {
    const { prisma } = database;
    const shop = await fixture();
    await prisma.product.update({
      where: { id: shop.productId },
      data: { isPublished: false },
    });
    const path = `${shop.route}/products/${shop.productId}`;
    const publication = `/stores/${shop.storeId}/products/${shop.productId}/publication`;
    const token = new JwtService().sign(
      { sub: shop.actorId.toString(), type: 'access' },
      { secret: accessSecret },
    );
    const publish = (isPublished: boolean) =>
      api()
        .patch(publication)
        .auth(token, { type: 'bearer' })
        .send({ isPublished });
    const { roleId } = await prisma.storeMember.findUniqueOrThrow({
      where: {
        userId_storeId: { userId: shop.actorId, storeId: shop.storeId },
      },
    });

    await api().get(path).expect(404);
    await publish(true).expect(403);
    const permission = await prisma.permission.create({
      data: { code: 'product:update' },
    });
    await prisma.rolePermission.create({
      data: { roleId, permissionId: permission.id },
    });
    await publish(true).expect(200, {
      id: shop.productId.toString(),
      isPublished: true,
    });
    await api().get(path).expect(200);
    await publish(false).expect(200, {
      id: shop.productId.toString(),
      isPublished: false,
    });
    await api().get(path).expect(404);
    await publish(true).expect(200);

    await prisma.store.update({
      where: { id: shop.storeId },
      data: { status: 'suspended' },
    });
    await publish(false).expect(403);
    const detail = await api().get(path).expect(200);
    expect(detail.body).toMatchObject({
      id: shop.productId.toString(),
      acceptsOrders: false,
    });
    const list = await api().get(`${shop.route}/products`).expect(200);
    expect(list.body.acceptsOrders).toBe(false);
  });
});
