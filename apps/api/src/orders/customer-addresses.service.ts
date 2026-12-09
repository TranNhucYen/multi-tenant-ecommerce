import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStore } from '../stores/assert-active-store';
import type { CreateCustomerAddressDto } from './dto/customer-address.dto';
import { lockCustomer } from './order-cart';

const addressSelect = {
  id: true,
  receiverName: true,
  receiverPhone: true,
  province: true,
  district: true,
  ward: true,
  addressLine: true,
  isDefault: true,
} satisfies Prisma.CustomerAddressSelect;

@Injectable()
export class CustomerAddressesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: bigint, customerId: bigint) {
    const addresses = await this.prisma.customerAddress.findMany({
      where: { storeId, customerId },
      select: addressSelect,
      orderBy: [{ isDefault: 'desc' }, { id: 'desc' }],
    });
    return addresses.map(toAddressResponse);
  }

  async create(
    storeId: bigint,
    customerId: bigint,
    data: CreateCustomerAddressDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      await lockCustomer(tx, storeId, customerId);
      const address = await tx.customerAddress.create({
        data: { ...data, storeId, customerId },
        select: addressSelect,
      });
      return toAddressResponse(address);
    });
  }
}

function toAddressResponse(
  address: Prisma.CustomerAddressGetPayload<{ select: typeof addressSelect }>,
) {
  return { ...address, id: address.id.toString() };
}
