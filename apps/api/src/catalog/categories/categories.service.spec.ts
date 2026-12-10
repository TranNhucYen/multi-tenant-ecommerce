import { ConflictException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';
import { CategoriesService } from './categories.service';

describe('CategoriesService', () => {
  it('does not allow deleting the default category', async () => {
    const productCount = jest.fn();
    const categoryDelete = jest.fn();
    const transaction = {
      $queryRaw: () => Promise.resolve([{ status: 'active' }]),
      category: {
        findFirst: jest
          .fn<(args: unknown) => Promise<{ id: bigint; isDefault: boolean }>>()
          .mockResolvedValue({ id: 4n, isDefault: true }),
        delete: categoryDelete,
      },
      product: { count: productCount },
    };
    const service = new CategoriesService({
      $transaction: (work: (tx: typeof transaction) => unknown) =>
        work(transaction),
    } as never);

    await expect(service.delete(2n, 4n)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(productCount).not.toHaveBeenCalled();
    expect(categoryDelete).not.toHaveBeenCalled();
  });

  it('does not allow deleting a category that still has products', async () => {
    const categoryDelete = jest.fn();
    const transaction = {
      $queryRaw: () => Promise.resolve([{ status: 'active' }]),
      category: {
        findFirst: jest
          .fn<(args: unknown) => Promise<{ id: bigint; isDefault: boolean }>>()
          .mockResolvedValue({ id: 5n, isDefault: false }),
        delete: categoryDelete,
      },
      product: {
        count: jest
          .fn<(args: unknown) => Promise<number>>()
          .mockResolvedValue(2),
      },
    };
    const service = new CategoriesService({
      $transaction: (work: (tx: typeof transaction) => unknown) =>
        work(transaction),
    } as never);

    await expect(service.delete(2n, 5n)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(categoryDelete).not.toHaveBeenCalled();
  });
});
