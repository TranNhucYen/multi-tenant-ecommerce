import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CartsController, OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [AuthModule, AuthorizationModule, PrismaModule],
  controllers: [OrdersController, CartsController],
  providers: [OrdersService],
})
export class OrdersModule {}
