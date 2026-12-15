import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER } from '@nestjs/core';

import { LinksModule } from './links/links.module';

import { AppService } from './app.service';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { CustomerAuthModule } from './customer-auth/customer-auth.module';
import { StoresModule } from './stores/stores.module';
import { CatalogModule } from './catalog/catalog.module';
import { InventoryModule } from './inventory/inventory.module';
import { SuppliersModule } from './suppliers/suppliers.module';
import { PurchaseOrdersModule } from './purchase-orders/purchase-orders.module';
import { PurchaseInvoicesModule } from './purchase-invoices/purchase-invoices.module';
import { PurchaseReturnsModule } from './purchase-returns/purchase-returns.module';
import { PromotionsModule } from './promotions/promotions.module';
import { OrdersModule } from './orders/orders.module';
import { CashLedgerModule } from './cash-ledger/cash-ledger.module';
import { ShippingModule } from './shipping/shipping.module';
import { SalesReturnsModule } from './sales-returns/sales-returns.module';
import { PlatformAdminModule } from './platform-admin/platform-admin.module';
import { SupportTicketsModule } from './support-tickets/support-tickets.module';
import { ReportsModule } from './reports/reports.module';
import { PrismaExceptionFilter } from './prisma/prisma-exception.filter';

@Module({
  imports: [
    LinksModule,
    AuthModule,
    CustomerAuthModule,
    StoresModule,
    CatalogModule,
    InventoryModule,
    SuppliersModule,
    PurchaseOrdersModule,
    PurchaseInvoicesModule,
    PurchaseReturnsModule,
    PromotionsModule,
    OrdersModule,
    CashLedgerModule,
    ShippingModule,
    SalesReturnsModule,
    PlatformAdminModule,
    SupportTicketsModule,
    ReportsModule,
    ConfigModule.forRoot({ isGlobal: true }),
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_FILTER, useClass: PrismaExceptionFilter },
  ],
})
export class AppModule {}
