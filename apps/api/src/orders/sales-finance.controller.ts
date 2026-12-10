import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { RecordOrderPaymentDto } from './dto/sales-finance.dto';
import { SalesFinanceService } from './sales-finance.service';

const storeIdPipe = new ParsePositiveBigIntIdPipe('storeId');
const orderIdPipe = new ParsePositiveBigIntIdPipe('orderId');
const shipmentIdPipe = new ParsePositiveBigIntIdPipe('shipmentId');

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/orders/:orderId')
export class SalesFinanceController {
  constructor(private readonly finance: SalesFinanceService) {}

  @Get('payments')
  @RequirePermissions('order:view')
  listPayments(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
  ) {
    return this.finance.listPayments(storeId, orderId);
  }

  @Post('payments')
  @RequirePermissions('payment:record')
  recordPayment(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
    @Body() data: RecordOrderPaymentDto,
  ) {
    return this.finance.recordPayment(
      storeId,
      orderId,
      request.authUser.id,
      data,
    );
  }

  @Post('shipments/:shipmentId/cod-settlements')
  @RequirePermissions('payment:record')
  recordCodSettlement(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Param('shipmentId', shipmentIdPipe) shipmentId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
    @Body() data: RecordOrderPaymentDto,
  ) {
    return this.finance.recordPayment(
      storeId,
      orderId,
      request.authUser.id,
      data,
      shipmentId,
    );
  }

  @Get('invoice')
  @RequirePermissions('order:view')
  getInvoice(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
  ) {
    return this.finance.getInvoice(storeId, orderId);
  }

  @Post('invoice')
  @RequirePermissions('invoice:issue')
  issueInvoice(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
  ) {
    return this.finance.issueInvoice(storeId, orderId);
  }

  @Post('invoice/void')
  @HttpCode(200)
  @RequirePermissions('invoice:issue')
  voidInvoice(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
  ) {
    return this.finance.voidInvoice(storeId, orderId);
  }
}
