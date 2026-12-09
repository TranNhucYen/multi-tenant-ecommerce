import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import {
  CustomerAccessGuard,
  type CustomerRequest,
} from '../customer-auth/customer-access.guard';
import { AddCartItemDto, StorefrontCheckoutDto } from './dto/order.dto';
import { OrdersService } from './orders.service';

@ApiBearerAuth()
@UseGuards(CustomerAccessGuard)
@Controller('storefront/:storefront/cart')
export class StorefrontCartController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  get(@Req() { customerAuth }: CustomerRequest) {
    return this.orders.getCart(
      BigInt(customerAuth.storeId),
      BigInt(customerAuth.id),
    );
  }

  @Post('items')
  add(@Req() { customerAuth }: CustomerRequest, @Body() data: AddCartItemDto) {
    return this.orders.addCartItem(
      BigInt(customerAuth.storeId),
      BigInt(customerAuth.id),
      data,
    );
  }

  @Delete('items/:variantUnitId')
  @HttpCode(204)
  remove(
    @Req() { customerAuth }: CustomerRequest,
    @Param('variantUnitId', new ParsePositiveBigIntIdPipe('variantUnitId'))
    variantUnitId: bigint,
  ) {
    return this.orders.removeCartItem(
      BigInt(customerAuth.storeId),
      BigInt(customerAuth.id),
      variantUnitId,
    );
  }

  @Post('checkout')
  async checkout(
    @Req() { customerAuth }: CustomerRequest,
    @Body() data: StorefrontCheckoutDto,
  ) {
    const order = await this.orders.create(BigInt(customerAuth.storeId), {
      channel: 'online',
      customerId: BigInt(customerAuth.id),
      actorId: null,
      data: { ...data, shippingFee: '0' },
    });

    return {
      id: order.id,
      code: order.code,
      status: order.status,
      paymentStatus: order.paymentStatus,
      subtotal: order.subtotal,
      discountAmount: order.discountAmount,
      shippingFee: order.shippingFee,
      totalAmount: order.totalAmount,
      receiverName: order.receiverName,
      receiverPhone: order.receiverPhone,
      shippingAddress: order.shippingAddress,
      note: order.note,
      createdAt: order.createdAt,
      orderItems: order.orderItems.map((item) => ({
        id: item.id,
        productName: item.productName,
        variantName: item.variantName,
        unitName: item.unitName,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountAmount: item.discountAmount,
        lineTotal: item.lineTotal,
      })),
    };
  }
}
