import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import {
  CreateShipmentDto,
  CreateShippingCarrierDto,
  UpdateShippingCarrierDto,
} from './dto/shipping.dto';
import { ShippingService } from './shipping.service';

const storeIdPipe = new ParsePositiveBigIntIdPipe('storeId');
const carrierIdPipe = new ParsePositiveBigIntIdPipe('carrierId');
const orderIdPipe = new ParsePositiveBigIntIdPipe('orderId');

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('shipping:manage')
@Controller('stores/:storeId')
export class ShippingController {
  constructor(private readonly shipping: ShippingService) {}

  @Get('shipping-carriers')
  listCarriers(@Param('storeId', storeIdPipe) storeId: bigint) {
    return this.shipping.listCarriers(storeId);
  }

  @Post('shipping-carriers')
  createCarrier(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Body() data: CreateShippingCarrierDto,
  ) {
    return this.shipping.createCarrier(storeId, data);
  }

  @Patch('shipping-carriers/:carrierId')
  updateCarrier(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('carrierId', carrierIdPipe) carrierId: bigint,
    @Body() data: UpdateShippingCarrierDto,
  ) {
    return this.shipping.updateCarrier(storeId, carrierId, data);
  }

  @Get('orders/:orderId/shipments')
  listShipments(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
  ) {
    return this.shipping.listShipments(storeId, orderId);
  }

  @Post('orders/:orderId/shipments')
  createShipment(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Body() data: CreateShipmentDto,
  ) {
    return this.shipping.createShipment(storeId, orderId, data);
  }
}
