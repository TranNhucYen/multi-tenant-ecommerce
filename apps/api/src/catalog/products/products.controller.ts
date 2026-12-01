import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RequirePermissions } from '../../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../../authorization/pipes/positive-bigint-id.pipe';
import { CreateProductDto } from './dto/create-product.dto';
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
    @Body() data: CreateProductDto,
  ) {
    return this.productsService.create(storeId, data);
  }
}
