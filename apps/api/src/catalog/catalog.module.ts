import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { CustomerAuthModule } from '../customer-auth/customer-auth.module';
import { PrismaService } from '../prisma/prisma.service';
import { CategoriesController } from './categories/categories.controller';
import { CategoriesService } from './categories/categories.service';
import { ProductsController } from './products/products.controller';
import { ProductsService } from './products/products.service';
import { StorefrontCatalogController } from './storefront/storefront-catalog.controller';
import { StorefrontCatalogService } from './storefront/storefront-catalog.service';

@Module({
  imports: [AuthModule, AuthorizationModule, CustomerAuthModule],
  controllers: [
    CategoriesController,
    ProductsController,
    StorefrontCatalogController,
  ],
  providers: [
    CategoriesService,
    ProductsService,
    StorefrontCatalogService,
    PrismaService,
  ],
})
export class CatalogModule {}
