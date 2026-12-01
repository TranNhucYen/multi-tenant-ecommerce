import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, jest } from '@jest/globals';
import type { Prisma, Supplier } from '../generated/prisma/client';
import type { SuppliersService as SuppliersServiceType } from './suppliers.service';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

const { SuppliersService } = jest.requireActual<{
  SuppliersService: typeof SuppliersServiceType;
}>('./suppliers.service');

const supplier: Supplier = {
  id: 4n,
  storeId: 2n,
  name: 'Supplier A',
  phone: null,
  email: null,
  address: null,
  taxCode: null,
  note: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
};

function setup() {
  const findMany = jest
    .fn<(args: Prisma.SupplierFindManyArgs) => Promise<Supplier[]>>()
    .mockResolvedValue([supplier]);
  const create = jest
    .fn<(args: Prisma.SupplierCreateArgs) => Promise<Supplier>>()
    .mockResolvedValue(supplier);
  const queryStore = jest.fn<() => Promise<{ status: string }[]>>();
  const transaction = { $queryRaw: queryStore, supplier: { create } };
  const prisma = {
    supplier: { findMany },
    $transaction: (work: (tx: typeof transaction) => unknown) =>
      work(transaction),
  };
  return {
    service: new SuppliersService(prisma as never),
    findMany,
    create,
    queryStore,
  };
}

describe('SuppliersService', () => {
  it('lists suppliers for the requested store and serializes their IDs', async () => {
    const { service, findMany } = setup();

    await expect(service.list(2n)).resolves.toEqual([
      { ...supplier, id: '4', storeId: '2' },
    ]);
    expect(findMany).toHaveBeenCalledWith({
      where: { storeId: 2n },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
  });

  it('creates a supplier for the requested store', async () => {
    const { service, create, queryStore } = setup();
    queryStore.mockResolvedValue([{ status: 'active' }]);

    await expect(service.create(2n, { name: supplier.name })).resolves.toEqual({
      ...supplier,
      id: '4',
      storeId: '2',
    });
    expect(create).toHaveBeenCalledWith({
      data: {
        storeId: 2n,
        name: supplier.name,
        phone: null,
        email: null,
        address: null,
        taxCode: null,
        note: null,
      },
    });
  });

  it('blocks supplier creation for a suspended store', async () => {
    const { service, create, queryStore } = setup();
    queryStore.mockResolvedValue([{ status: 'suspended' }]);

    await expect(
      service.create(2n, { name: supplier.name }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(create).not.toHaveBeenCalled();
  });
});
