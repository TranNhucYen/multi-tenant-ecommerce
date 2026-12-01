import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaService } from '../prisma/prisma.service';
import { CategoriesController } from './categories/categories.controller';
import { CategoriesService } from './categories/categories.service';
import { ProductsController } from './products/products.controller';
import { ProductsService } from './products/products.service';

@Module({
  imports: [AuthModule, AuthorizationModule],
  controllers: [CategoriesController, ProductsController],
  providers: [CategoriesService, ProductsService, PrismaService],
})
export class CatalogModule {}
