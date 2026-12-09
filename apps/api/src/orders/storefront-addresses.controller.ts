import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  CustomerAccessGuard,
  type CustomerRequest,
} from '../customer-auth/customer-access.guard';
import { CustomerAddressesService } from './customer-addresses.service';
import { CreateCustomerAddressDto } from './dto/customer-address.dto';

@ApiBearerAuth()
@UseGuards(CustomerAccessGuard)
@Controller('storefront/:storefront/addresses')
export class StorefrontAddressesController {
  constructor(private readonly addresses: CustomerAddressesService) {}

  @Get()
  list(@Req() { customerAuth }: CustomerRequest) {
    return this.addresses.list(
      BigInt(customerAuth.storeId),
      BigInt(customerAuth.id),
    );
  }

  @Post()
  create(
    @Req() { customerAuth }: CustomerRequest,
    @Body() data: CreateCustomerAddressDto,
  ) {
    return this.addresses.create(
      BigInt(customerAuth.storeId),
      BigInt(customerAuth.id),
      data,
    );
  }
}
