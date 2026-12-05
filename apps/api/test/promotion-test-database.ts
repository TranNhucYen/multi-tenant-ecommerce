import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe } from '@jest/globals';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client';

const databaseUrl = process.env.TEST_DATABASE_URL;
export const describeWithDatabase = databaseUrl ? describe : describe.skip;

export async function openPromotionDatabase() {
  const schema = `promotion_e2e_${randomUUID().replaceAll('-', '')}`;
  const migration = await readFile(
    join(__dirname, '../prisma/migrations/20261120101016_init/migration.sql'),
    'utf8',
  );
  const admin = new Client({ connectionString: databaseUrl });
  let schemaCreated = false;
  try {
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    schemaCreated = true;
    await admin.query(`SET search_path TO "${schema}"`);
    await admin.query(migration);
  } catch (error) {
    try {
      if (schemaCreated) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await admin.end();
    }
    throw error;
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg(
      { connectionString: databaseUrl, options: `-c search_path=${schema}` },
      { schema },
    ),
  });
  return {
    prisma,
    async close() {
      try {
        await prisma.$disconnect();
      } finally {
        try {
          await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        } finally {
          await admin.end();
        }
      }
    },
  };
}

export async function seedCheckout(prisma: PrismaClient) {
  const slug = randomUUID();
  const { id: actorId } = await prisma.user.create({
    data: {
      email: `${slug}@example.test`,
      password: 'fixture',
      fullName: 'Seller',
      type: 'seller',
    },
  });
  const { id: storeId } = await prisma.store.create({
    data: { name: 'Fixture store', slug, ownerId: actorId },
  });
  const { id: roleId } = await prisma.role.create({
    data: { name: 'Owner', storeId },
  });
  await prisma.storeMember.create({
    data: { userId: actorId, storeId, roleId },
  });
  await prisma.storeSetting.create({
    data: { storeId, deductStockAt: 'created' },
  });
  const { id: customerGroupId } = await prisma.customerGroup.create({
    data: { storeId, name: 'Customers' },
  });
  const { id: categoryId } = await prisma.category.create({
    data: { storeId, name: 'Groceries' },
  });
  const { id: productId } = await prisma.product.create({
    data: { storeId, categoryId, name: 'Tea', isPublished: true },
  });
  const { id: unitId } = await prisma.unit.create({
    data: { storeId, name: 'Box' },
  });
  const createShopper = async (name: string) => {
    const { id: customerId } = await prisma.customer.create({
      data: { storeId, customerGroupId, fullName: name },
    });
    const { id: variantId } = await prisma.productVariant.create({
      data: { storeId, productId, name, sku: name },
    });
    await prisma.inventoryLevel.create({
      data: { storeId, variantId, quantity: 10 },
    });
    const { id: variantUnitId } = await prisma.variantUnit.create({
      data: { storeId, variantId, unitId, isBase: true, price: 100_000 },
    });
    return { customerId, variantId, variantUnitId };
  };
  const shoppers = [
    await createShopper('First'),
    await createShopper('Second'),
  ] as const;
  const { id: promotionId } = await prisma.promotion.create({
    data: {
      storeId,
      createdBy: actorId,
      name: 'Checkout code',
      scope: 'order',
      status: 'active',
      discountType: 'fixed_amount',
      discountValue: 10_000,
      startsAt: new Date(Date.now() - 86_400_000),
      endsAt: new Date(Date.now() + 86_400_000),
    },
  });
  const code = await prisma.promotionCode.create({
    data: {
      storeId,
      promotionId,
      code: 'SAVE',
      usageLimit: 10,
      usageLimitPerCustomer: 1,
    },
  });
  return { storeId, actorId, code, productId, shoppers };
}
