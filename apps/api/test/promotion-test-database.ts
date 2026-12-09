import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '../src/generated/prisma/client';

export {
  describeWithDatabase,
  openTestDatabase as openPromotionDatabase,
} from './postgres-test-database';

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
