import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { CustomerAddressesService } from './customer-addresses.service';
import { SearchCustomersQueryDto } from './dto/search-customers-query.dto';
import { OrdersService } from './orders.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('customer:view')
@Controller('stores/:storeId/customers')
export class SellerCustomersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly addresses: CustomerAddressesService,
  ) {}

  @Get()
  find(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Query() { search }: SearchCustomersQueryDto,
  ) {
    return this.orders.findCustomers(storeId, search);
  }

  @Get(':customerId/addresses')
  listAddresses(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('customerId', new ParsePositiveBigIntIdPipe('customerId'))
    customerId: bigint,
  ) {
    return this.addresses.list(storeId, customerId);
  }
}
