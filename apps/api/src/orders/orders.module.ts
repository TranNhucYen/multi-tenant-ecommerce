import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { CustomerAuthModule } from '../customer-auth/customer-auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CartsController, OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { StorefrontCartController } from './storefront-cart.controller';

@Module({
  imports: [AuthModule, AuthorizationModule, CustomerAuthModule, PrismaModule],
  controllers: [OrdersController, CartsController, StorefrontCartController],
  providers: [OrdersService],
})
export class OrdersModule {}
