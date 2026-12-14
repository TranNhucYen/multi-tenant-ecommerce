import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { DocumentCodeReservations } from '../common/document-code-reservations.service';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { ReceivePurchaseOrderDto } from './dto/receive-purchase-order.dto';
import { PurchaseOrdersService } from './purchase-orders.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/purchase-orders')
export class PurchaseOrdersController {
  constructor(
    private readonly purchaseOrdersService: PurchaseOrdersService,
    private readonly codes: DocumentCodeReservations,
  ) {}

  @Post('reserve-code')
  @RequirePermissions('purchase:create')
  reserveCode(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
  ) {
    return this.codes.reserve('purchase_orders', storeId, request.authUser.id);
  }

  @Get()
  @RequirePermissions('purchase:view')
  list(@Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint) {
    return this.purchaseOrdersService.list(storeId);
  }

  @Get(':purchaseOrderId')
  @RequirePermissions('purchase:view')
  get(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('purchaseOrderId', new ParsePositiveBigIntIdPipe('purchaseOrderId')) purchaseOrderId: bigint,
  ) {
    return this.purchaseOrdersService.get(storeId, purchaseOrderId);
  }

  @Post()
  @RequirePermissions('purchase:create')
  async create(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
    @Body() data: CreatePurchaseOrderDto,
  ) {
    const reserved = await this.codes.read(
      data.codeReservation,
      'purchase_orders',
      storeId,
      request.authUser.id,
    );
    return this.purchaseOrdersService.create(storeId, request.authUser.id, data, reserved);
  }

  @Post(':purchaseOrderId/order')
  @RequirePermissions('purchase:create')
  placeOrder(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('purchaseOrderId', new ParsePositiveBigIntIdPipe('purchaseOrderId')) purchaseOrderId: bigint,
  ) {
    return this.purchaseOrdersService.placeOrder(storeId, purchaseOrderId);
  }

  @Post(':purchaseOrderId/receive')
  @RequirePermissions('purchase:receive')
  receive(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('purchaseOrderId', new ParsePositiveBigIntIdPipe('purchaseOrderId')) purchaseOrderId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
    @Body() data: ReceivePurchaseOrderDto,
  ) {
    return this.purchaseOrdersService.receive(
      storeId,
      purchaseOrderId,
      request.authUser.id,
      data,
    );
  }
}
