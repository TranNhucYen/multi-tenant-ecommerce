import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { DocumentCodeReservations } from '../common/document-code-reservations.service';
import { CreatePurchaseReturnDto, RecordPurchaseReturnRefundDto } from './dto/purchase-return.dto';
import { PurchaseReturnsService } from './purchase-returns.service';

type AuthenticatedRequest = Request & { authUser: AuthenticatedUser };

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('purchase_return:manage')
@Controller('stores/:storeId/purchase-returns')
export class PurchaseReturnsController {
  constructor(
    private readonly purchaseReturns: PurchaseReturnsService,
    private readonly codes: DocumentCodeReservations,
  ) {}

  @Post('reserve-code')
  reserveCode(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.codes.reserve('purchase_returns', storeId, request.authUser.id);
  }

  @Get()
  list(@Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint) {
    return this.purchaseReturns.list(storeId);
  }

  @Get('refund-payment-methods')
  listRefundPaymentMethods(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
  ) {
    return this.purchaseReturns.listRefundPaymentMethods(storeId);
  }

  @Get(':returnId')
  get(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('returnId', new ParsePositiveBigIntIdPipe('returnId')) returnId: bigint,
  ) {
    return this.purchaseReturns.get(storeId, returnId);
  }

  @Post()
  async create(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: CreatePurchaseReturnDto,
  ) {
    const reserved = await this.codes.read(
      data.codeReservation,
      'purchase_returns',
      storeId,
      request.authUser.id,
    );
    return this.purchaseReturns.create(storeId, request.authUser.id, data, reserved);
  }

  @Post(':returnId/complete')
  complete(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('returnId', new ParsePositiveBigIntIdPipe('returnId')) returnId: bigint,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.purchaseReturns.complete(storeId, returnId, request.authUser.id);
  }

  @Post(':returnId/refunds')
  recordRefund(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('returnId', new ParsePositiveBigIntIdPipe('returnId')) returnId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: RecordPurchaseReturnRefundDto,
  ) {
    return this.purchaseReturns.recordRefund(storeId, returnId, request.authUser.id, data);
  }
}
