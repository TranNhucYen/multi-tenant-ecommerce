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
import { DocumentCodeReservations } from '../common/document-code-reservations.service';
import {
  CompleteSalesReturnDto,
  CreateSalesReturnDto,
  RecordSalesReturnRefundDto,
} from './dto/sales-return.dto';
import { SalesReturnsService } from './sales-returns.service';

const storeIdPipe = new ParsePositiveBigIntIdPipe('storeId');
const orderIdPipe = new ParsePositiveBigIntIdPipe('orderId');
const returnIdPipe = new ParsePositiveBigIntIdPipe('returnId');
type AuthenticatedRequest = Request & { authUser: AuthenticatedUser };

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('sales_return:manage')
@Controller('stores/:storeId/orders/:orderId/sales-returns')
export class SalesReturnsController {
  constructor(
    private readonly returns: SalesReturnsService,
    private readonly codes: DocumentCodeReservations,
  ) {}

  @Post('reserve-code')
  reserveCode(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.codes.reserve('sales_returns', storeId, request.authUser.id);
  }

  @Get()
  list(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
  ) {
    return this.returns.list(storeId, orderId);
  }

  @Get(':returnId')
  get(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Param('returnId', returnIdPipe) returnId: bigint,
  ) {
    return this.returns.get(storeId, orderId, returnId);
  }

  @Post()
  async create(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: CreateSalesReturnDto,
  ) {
    const reserved = await this.codes.read(
      data.codeReservation,
      'sales_returns',
      storeId,
      request.authUser.id,
    );
    return this.returns.create(
      storeId,
      orderId,
      request.authUser.id,
      data,
      reserved,
    );
  }

  @Post(':returnId/complete')
  @HttpCode(200)
  complete(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Param('returnId', returnIdPipe) returnId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: CompleteSalesReturnDto,
  ) {
    return this.returns.complete(
      storeId,
      orderId,
      returnId,
      request.authUser.id,
      data,
    );
  }

  @Post(':returnId/cancel')
  @HttpCode(200)
  cancel(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Param('returnId', returnIdPipe) returnId: bigint,
  ) {
    return this.returns.cancel(storeId, orderId, returnId);
  }

  @Post(':returnId/refunds')
  recordRefund(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Param('returnId', returnIdPipe) returnId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: RecordSalesReturnRefundDto,
  ) {
    return this.returns.recordRefund(
      storeId,
      orderId,
      returnId,
      request.authUser.id,
      data,
    );
  }
}
