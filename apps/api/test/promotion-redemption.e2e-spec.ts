import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, it } from '@jest/globals';
import { Prisma } from '../src/generated/prisma/client';
import {
  cancelOrderPromotions,
  priceOrder,
  redeemOrderPromotions,
} from '../src/promotions/order-promotions';
import {
  describeWithDatabase,
  openPromotionDatabase,
  seedCheckout,
} from './promotion-test-database';

describeWithDatabase('Promotion redemption transactions (PostgreSQL)', () => {
  let database: Awaited<ReturnType<typeof openPromotionDatabase>>;
  let fixture: Awaited<ReturnType<typeof seedCheckout>>;

  beforeAll(async () => {
    database = await openPromotionDatabase();
  }, 20_000);

  afterAll(async () => {
    await database?.close();
  }, 20_000);

  beforeEach(async () => {
    fixture = await seedCheckout(database.prisma);
  });

  function redeem(customerId: bigint) {
    const { storeId, code, productId } = fixture;
    return database.prisma.$transaction(
      async (tx) => {
        const pricing = await priceOrder(
          tx,
          storeId,
          [code.code],
          [{ productId, unitPrice: new Prisma.Decimal(100_000), quantity: 1 }],
          'VND',
        );
        const order = await tx.order.create({
          data: {
            storeId,
            customerId,
            code: randomUUID(),
            channel: 'online',
            subtotal: pricing.subtotal,
            discountAmount: pricing.orderDiscountAmount,
            totalAmount: pricing.merchandiseTotal,
          },
        });
        await redeemOrderPromotions(tx, order, pricing.redemptions);
        return order;
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  function usage() {
    return database.prisma.promotionCode.findUniqueOrThrow({
      where: { id: fixture.code.id },
      select: { usedCount: true },
    });
  }

  it('grants one remaining use across concurrent transactions and rolls back the losing order', async () => {
    const { prisma } = database;
    const { storeId, shoppers, code } = fixture;
    await prisma.promotionCode.update({
      where: { id: code.id },
      data: { usageLimit: 1 },
    });
    const results = await Promise.allSettled(
      shoppers.map(({ customerId }) => redeem(customerId)),
    );
    const winner = results.find((result) => result.status === 'fulfilled');
    const loser = results.find((result) => result.status === 'rejected');

    expect(winner?.value.totalAmount.toString()).toBe('90000');
    expect(loser).toMatchObject({ reason: { status: 409 } });
    await expect(usage()).resolves.toEqual({ usedCount: 1 });
    await expect(prisma.order.count({ where: { storeId } })).resolves.toBe(1);
    await expect(
      prisma.promotionRedemption.findMany({
        where: { storeId },
        select: {
          orderId: true,
          customerId: true,
          promotionCodeId: true,
          discountAmount: true,
        },
      }),
    ).resolves.toEqual([
      {
        orderId: winner?.value.id,
        customerId: winner?.value.customerId,
        promotionCodeId: code.id,
        discountAmount: new Prisma.Decimal(10_000),
      },
    ]);
  });

  it('rejects another use by the same customer and lets a different customer use the code', async () => {
    const [first, second] = fixture.shoppers;
    await redeem(first.customerId);
    await expect(redeem(first.customerId)).rejects.toMatchObject({
      status: 409,
    });
    await expect(usage()).resolves.toEqual({ usedCount: 1 });
    await redeem(second.customerId);
    await expect(usage()).resolves.toEqual({ usedCount: 2 });
    await expect(
      database.prisma.order.count({ where: { storeId: fixture.storeId } }),
    ).resolves.toBe(2);
  });

  it('restores a code use once when promotion cancellation is retried', async () => {
    const [first] = fixture.shoppers;
    const { id: orderId, storeId } = await redeem(first.customerId);
    const cancel = () =>
      database.prisma.$transaction((tx) =>
        cancelOrderPromotions(tx, storeId, orderId),
      );
    await Promise.all([cancel(), cancel()]);

    await expect(usage()).resolves.toEqual({ usedCount: 0 });
    await expect(
      database.prisma.promotionRedemption.findMany({
        where: { storeId, orderId },
        select: { cancelledAt: true },
      }),
    ).resolves.toEqual([{ cancelledAt: expect.any(Date) }]);
    await expect(redeem(first.customerId)).resolves.toMatchObject({
      customerId: first.customerId,
    });
    await expect(usage()).resolves.toEqual({ usedCount: 1 });
  });
});
