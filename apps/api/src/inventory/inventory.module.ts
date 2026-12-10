import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { StockChecksController } from './stock-checks.controller';
import { StockChecksService } from './stock-checks.service';

@Module({
  imports: [AuthModule, AuthorizationModule, PrismaModule],
  controllers: [InventoryController, StockChecksController],
  providers: [InventoryService, StockChecksService],
})
export class InventoryModule {}
