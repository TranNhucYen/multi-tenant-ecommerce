import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { CustomerAuthModule } from '../customer-auth/customer-auth.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CustomerAddressesService } from './customer-addresses.service';
import { CartsController, OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { StorefrontAddressesController } from './storefront-addresses.controller';
import { StorefrontCartController } from './storefront-cart.controller';

@Module({
  imports: [AuthModule, AuthorizationModule, CustomerAuthModule, PrismaModule],
  controllers: [
    OrdersController,
    CartsController,
    StorefrontCartController,
    StorefrontAddressesController,
  ],
  providers: [OrdersService, CustomerAddressesService],
})
export class OrdersModule {}
