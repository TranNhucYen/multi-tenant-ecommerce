import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Supplier } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateSupplierDto } from './dto/create-supplier.dto';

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
      const [store] = await transaction.$queryRaw<{ status: string }[]>`
        SELECT status::text FROM stores WHERE id = ${storeId} FOR SHARE`;
        
      if (!store) throw new NotFoundException('Store not found');
      if (store.status !== 'active') {
        throw new ForbiddenException('Store is suspended');
      }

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
}

function toSupplierResponse(supplier: Supplier) {
  return {
    ...supplier,
    id: supplier.id.toString(),
    storeId: supplier.storeId.toString(),
  };
}
