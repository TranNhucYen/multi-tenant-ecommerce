import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { AuthorizationService } from '../authorization/authorization.service';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import {
  ParsePositiveBigIntIdPipe,
  parsePositiveBigIntId,
} from '../authorization/pipes/positive-bigint-id.pipe';
import {
  AddCartItemDto,
  CancelOrderDto,
  CheckoutCartDto,
  CreateManualOrderDto,
  CreatePosOrderDto,
  QuotePosOrderDto,
  RecordCancellationRefundDto,
  UpdateOrderStatusDto,
} from './dto/order.dto';
import { OrdersService } from './orders.service';

type AuthenticatedRequest = Request & { authUser: AuthenticatedUser };
const storeIdPipe = new ParsePositiveBigIntIdPipe('storeId');
const orderIdPipe = new ParsePositiveBigIntIdPipe('orderId');
const customerIdPipe = new ParsePositiveBigIntIdPipe('customerId');

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get()
  @RequirePermissions('order:view')
  list(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Query('beforeId') beforeId?: string,
  ) {
    return this.orders.list(
      storeId,
      beforeId === undefined
        ? undefined
        : parsePositiveBigIntId(beforeId, 'beforeId'),
    );
  }

  @Get(':orderId')
  @RequirePermissions('order:view')
  get(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
  ) {
    return this.orders.get(storeId, orderId);
  }

  @Post('manual')
  @RequirePermissions('order:create')
  createManual(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: CreateManualOrderDto,
  ) {
    return this.orders.create(storeId, {
      channel: 'manual',
      actorId: request.authUser.id,
      data,
    });
  }

  @Get('pos/payment-methods')
  @RequirePermissions('order:create', 'payment:record')
  listPosPaymentMethods(@Param('storeId', storeIdPipe) storeId: bigint) {
    return this.orders.listPosPaymentMethods(storeId);
  }

  @Post('pos/quote')
  @HttpCode(200)
  @RequirePermissions('order:create', 'payment:record')
  quotePos(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Body() data: QuotePosOrderDto,
  ) {
    return this.orders.quotePos(storeId, data);
  }

  @Post('pos')
  @RequirePermissions('order:create', 'payment:record')
  async createPos(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: CreatePosOrderDto,
  ) {
    const actorId = request.authUser.id;
    if (
      data.issueInvoice &&
      !(await this.authorization.hasPermissions(actorId, storeId, [
        'invoice:issue',
      ]))
    ) {
      throw new ForbiddenException(
        'You do not have permission to issue invoices',
      );
    }
    return this.orders.create(storeId, { channel: 'pos', actorId, data });
  }

  @Patch(':orderId/status')
  @RequirePermissions('order:update_status')
  updateStatus(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: UpdateOrderStatusDto,
  ) {
    return this.orders.updateStatus(
      storeId,
      orderId,
      request.authUser.id,
      data,
    );
  }

  @Post(':orderId/cancel')
  @HttpCode(200)
  @RequirePermissions('order:cancel')
  cancel(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: CancelOrderDto,
  ) {
    return this.orders.cancel(storeId, orderId, request.authUser.id, data);
  }

  @Post(':orderId/cancellation-refunds')
  @RequirePermissions('order:cancel', 'payment:record')
  recordCancellationRefund(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('orderId', orderIdPipe) orderId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: RecordCancellationRefundDto,
  ) {
    return this.orders.recordCancellationRefund(
      storeId,
      orderId,
      request.authUser.id,
      data,
    );
  }
}

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/customers/:customerId/cart')
export class CartsController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @RequirePermissions('order:create')
  get(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('customerId', customerIdPipe) customerId: bigint,
  ) {
    return this.orders.getCart(storeId, customerId);
  }

  @Post('items')
  @RequirePermissions('order:create')
  add(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('customerId', customerIdPipe) customerId: bigint,
    @Body() data: AddCartItemDto,
  ) {
    return this.orders.addCartItem(storeId, customerId, data);
  }

  @Delete('items/:variantUnitId')
  @HttpCode(204)
  @RequirePermissions('order:create')
  remove(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('customerId', customerIdPipe) customerId: bigint,
    @Param('variantUnitId', new ParsePositiveBigIntIdPipe('variantUnitId'))
    variantUnitId: bigint,
  ) {
    return this.orders.removeCartItem(storeId, customerId, variantUnitId);
  }

  @Post('checkout')
  @RequirePermissions('order:create')
  checkout(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('customerId', customerIdPipe) customerId: bigint,
    @Body() data: CheckoutCartDto,
  ) {
    return this.orders.create(storeId, {
      channel: 'online',
      customerId,
      actorId: null,
      data,
    });
  }
}
