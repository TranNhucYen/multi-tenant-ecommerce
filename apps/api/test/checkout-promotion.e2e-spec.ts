import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it } from '@jest/globals';
import type { PrismaClient } from '../src/generated/prisma/client';
import { OrdersService } from '../src/orders/orders.service';
import type { PrismaService } from '../src/prisma/prisma.service';

import {
  describeWithDatabase,
  openPromotionDatabase,
  seedCheckout,
} from './promotion-test-database';

describeWithDatabase('Promotion redemption in checkout (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openPromotionDatabase>>;
  let prisma: PrismaClient;
  let orders: OrdersService;
  let fixture: Awaited<ReturnType<typeof seedCheckout>>;

  beforeAll(async () => {
    database = await openPromotionDatabase();
    prisma = database.prisma;
    orders = new OrdersService(prisma as PrismaService);
  }, 20_000);

  afterAll(async () => {
    await database?.close();
  }, 20_000);

  beforeEach(async () => {
    fixture = await seedCheckout(prisma);
    for (const { customerId, variantUnitId } of fixture.shoppers) {
      await orders.addCartItem(fixture.storeId, customerId, {
        variantUnitId: variantUnitId.toString(),
        quantity: 1,
      });
    }
  });

  function checkout(customerId: bigint) {
    return orders.create(fixture.storeId, {
      channel: 'online',
      actorId: null,
      customerId,
      data: {
        requestId: randomUUID(),
        shippingFee: '0',
        codes: [fixture.code.code],
      },
    });
  }

  function usage() {
    return prisma.promotionCode.findUniqueOrThrow({
      where: { id: fixture.code.id },
      select: { usedCount: true },
    });
  }

  function stock(variantId: bigint) {
    return prisma.inventoryLevel.findUniqueOrThrow({
      where: { variantId },
      select: { quantity: true },
    });
  }

  it('awards the final code use to one checkout and rolls back the other', async () => {
    const { storeId, shoppers, code } = fixture;
    await prisma.promotionCode.update({
      where: { id: code.id },
      data: { usageLimit: 1 },
    });

    // The carts use different variants so stock locks cannot serialize both checkouts.
    const results = await Promise.allSettled(
      shoppers.map(({ customerId }) => checkout(customerId)),
    );
    const winnerIndex = results.findIndex(
      ({ status }) => status === 'fulfilled',
    );
    const loserIndex = results.findIndex(({ status }) => status === 'rejected');
    expect(winnerIndex).toBeGreaterThanOrEqual(0);
    expect(loserIndex).toBeGreaterThanOrEqual(0);
    const winner = shoppers[winnerIndex]!;
    const loser = shoppers[loserIndex]!;
    expect(results[loserIndex]).toMatchObject({ reason: { status: 409 } });

    await expect(usage()).resolves.toEqual({ usedCount: 1 });
    await expect(
      prisma.order.findMany({
        where: { storeId },
        select: { customerId: true },
      }),
    ).resolves.toEqual([{ customerId: winner.customerId }]);
    await expect(
      prisma.promotionRedemption.findMany({
        where: { storeId },
        select: { customerId: true, promotionCodeId: true },
      }),
    ).resolves.toEqual([
      { customerId: winner.customerId, promotionCodeId: code.id },
    ]);
    await expect(orders.getCart(storeId, winner.customerId)).resolves.toEqual(
      [],
    );
    await expect(
      orders.getCart(storeId, loser.customerId),
    ).resolves.toMatchObject([
      { variantUnitId: loser.variantUnitId.toString(), quantity: 1 },
    ]);
    await expect(stock(winner.variantId)).resolves.toEqual({ quantity: 9 });
    await expect(stock(loser.variantId)).resolves.toEqual({ quantity: 10 });
    await expect(
      prisma.stockMovement.count({ where: { storeId, type: 'sale_out' } }),
    ).resolves.toBe(1);
  });

  it('enforces the per-customer limit independently of the total limit', async () => {
    const { storeId, shoppers } = fixture;
    const [first, second] = shoppers;
    await checkout(first.customerId);
    await orders.addCartItem(storeId, first.customerId, {
      variantUnitId: first.variantUnitId.toString(),
      quantity: 1,
    });

    await expect(checkout(first.customerId)).rejects.toMatchObject({
      status: 409,
    });
    await expect(usage()).resolves.toEqual({ usedCount: 1 });
    await expect(
      orders.getCart(storeId, first.customerId),
    ).resolves.toMatchObject([{ quantity: 1 }]);
    await expect(stock(first.variantId)).resolves.toEqual({ quantity: 9 });

    await expect(checkout(second.customerId)).resolves.toMatchObject({
      customerId: second.customerId.toString(),
    });
    await expect(usage()).resolves.toEqual({ usedCount: 2 });
    await expect(prisma.order.count({ where: { storeId } })).resolves.toBe(2);
  });

  it('releases the code and restores stock once when cancellation is retried', async () => {
    const { storeId, shoppers, actorId } = fixture;
    const [first] = shoppers;
    const placed = await checkout(first.customerId);
    const orderId = BigInt(placed.id);
    await expect(usage()).resolves.toEqual({ usedCount: 1 });
    const cancel = () =>
      orders.cancel(storeId, orderId, actorId, {
        reason: 'Customer cancelled before confirmation',
        stockRecovered: true,
      });

    await expect(Promise.all([cancel(), cancel()])).resolves.toMatchObject([
      { status: 'cancelled' },
      { status: 'cancelled' },
    ]);
    await expect(usage()).resolves.toEqual({ usedCount: 0 });
    await expect(stock(first.variantId)).resolves.toEqual({ quantity: 10 });
    await expect(
      prisma.promotionRedemption.findMany({
        where: { storeId, orderId },
        select: { cancelledAt: true },
      }),
    ).resolves.toEqual([{ cancelledAt: expect.any(Date) }]);
    await expect(
      prisma.stockMovement.count({
        where: { storeId, type: 'order_cancel_in' },
      }),
    ).resolves.toBe(1);
    await expect(
      prisma.orderStatusLog.count({
        where: { storeId, orderId, status: 'cancelled' },
      }),
    ).resolves.toBe(1);
  });
});
