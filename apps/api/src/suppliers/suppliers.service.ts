import { Injectable, NotFoundException } from '@nestjs/common';
import type { Supplier } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStore } from '../stores/assert-active-store';
import type { CreateSupplierDto } from './dto/create-supplier.dto';
import type { UpdateSupplierDto } from './dto/update-supplier.dto';

@Injectable()
export class SuppliersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: bigint) {
    const suppliers = await this.prisma.supplier.findMany({
      where: { storeId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return suppliers.map(toSupplierResponse);
  }

  async create(storeId: bigint, data: CreateSupplierDto) {
    return this.prisma.$transaction(async (transaction) => {
      await assertActiveStore(transaction, storeId);

      const supplier = await transaction.supplier.create({
        data: {
          storeId,
          name: data.name,
          phone: data.phone ?? null,
          email: data.email?.toLowerCase() ?? null,
          address: data.address ?? null,
          taxCode: data.taxCode ?? null,
          note: data.note ?? null,
        },
      });
      return toSupplierResponse(supplier);
    });
  }

  async update(storeId: bigint, supplierId: bigint, { email, ...fields }: UpdateSupplierDto) {
    return this.prisma.$transaction(async (transaction) => {
      await assertActiveStore(transaction, storeId);
      const [supplier] = await transaction.supplier.updateManyAndReturn({
        where: { id: supplierId, storeId },
        data: {
          ...fields,
          ...(email !== undefined && { email: email?.toLowerCase() ?? null }),
        },
      });
      if (!supplier) throw new NotFoundException('Supplier not found in this store');
      return toSupplierResponse(supplier);
    });
  }
}

function toSupplierResponse(supplier: Supplier) {
  return {
    ...supplier,
    id: supplier.id.toString(),
    storeId: supplier.storeId.toString(),
  };
}
