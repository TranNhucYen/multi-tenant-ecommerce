import { describe, expect, it, jest } from '@jest/globals';
import { InventoryService } from './inventory.service';

function setup(status = 'active', quantity = 0, previousMovement = false) {
  const movement = {
    id: 9n,
    storeId: 1n,
    variantId: 2n,
    type: 'initial',
    quantityChange: 10,
    quantityAfter: 10,
    referenceType: null,
    referenceId: null,
    note: null,
    createdBy: 3n,
    createdAt: new Date(),
  };
  const tx = {
    $queryRaw: jest.fn<() => Promise<unknown>>()
      .mockResolvedValueOnce([{ status }])
      .mockResolvedValueOnce([{ quantity }])
      .mockResolvedValueOnce([{ at: movement.createdAt }]),
    productVariant: { update: jest.fn() },
    inventoryLevel: { update: jest.fn() },
    stockMovement: {
      findFirst: jest.fn<() => Promise<unknown>>()
        .mockResolvedValue(previousMovement ? { id: 4n } : null),
      create: jest.fn<() => Promise<typeof movement>>().mockResolvedValue(movement),
    },
  };
  const service = new InventoryService({
    $transaction: async (work: (client: typeof tx) => Promise<unknown>) => work(tx),
  } as never);

  return { service, tx };
}

describe('InventoryService', () => {
  const data = { quantity: 10, unitCost: '12.50' };

  it('writes cost, balance, and a movement for the authenticated actor', async () => {
    const { service, tx } = setup();

    const result = await service.recordOpeningStock(1n, 2n, 3n, data);

    expect(result.costPrice).toBe('12.5');
    expect(result.movement).toMatchObject({ id: '9', createdBy: '3' });
    expect(tx.productVariant.update).toHaveBeenCalledWith({
      where: { id_storeId: { id: 2n, storeId: 1n } },
      data: { costPrice: expect.anything() },
    });
    expect(tx.inventoryLevel.update).toHaveBeenCalledWith({
      where: { variantId: 2n, storeId: 1n },
      data: { quantity: 10 },
    });
    expect(tx.stockMovement.create.mock.calls).toEqual([[
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'initial',
          storeId: 1n,
          variantId: 2n,
          createdBy: 3n,
          quantityChange: 10,
          quantityAfter: 10,
        }),
      }),
    ]]);
  });

  it.each([[0, true], [4, false]] as const)(
    'rejects opening stock with quantity %i and previous movement %s',
    async (quantity, previousMovement) => {
      const { service, tx } = setup('active', quantity, previousMovement);

      await expect(service.recordOpeningStock(1n, 2n, 3n, data))
        .rejects.toMatchObject({ status: 409 });
      expect(tx.inventoryLevel.update).not.toHaveBeenCalled();
    },
  );

  it('rejects opening stock for a suspended store', async () => {
    const { service, tx } = setup('suspended');

    await expect(service.recordOpeningStock(1n, 2n, 3n, data))
      .rejects.toMatchObject({ status: 403 });
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
});
