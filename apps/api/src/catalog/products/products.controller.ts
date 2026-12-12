import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../../auth/types/jwt-payload.type';
import { RequirePermissions } from '../../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../../authorization/pipes/positive-bigint-id.pipe';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductPublicationDto } from './dto/update-product-publication.dto';
import { ProductsService } from './products.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @RequirePermissions('product:view')
  list(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
  ) {
    return this.productsService.list(storeId);
  }

  @Post()
  @RequirePermissions('product:create')
  create(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() { authUser }: Request & { authUser: AuthenticatedUser },
    @Body() data: CreateProductDto,
  ) {
    return this.productsService.create(storeId, data, authUser.id);
  }

  @Patch(':productId/publication')
  @RequirePermissions('product:update')
  setPublication(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('productId', new ParsePositiveBigIntIdPipe('productId'))
    productId: bigint,
    @Body() data: UpdateProductPublicationDto,
  ) {
    return this.productsService.setPublication(
      storeId,
      productId,
      data.isPublished,
    );
  }
}
