import { Controller, Get, Header, Param, Query } from '@nestjs/common';
import { ParsePositiveBigIntIdPipe } from '../../authorization/pipes/positive-bigint-id.pipe';
import { StorefrontCatalogQueryDto } from './storefront-catalog-query.dto';
import { StorefrontCatalogService } from './storefront-catalog.service';

@Controller('storefront/:storefront')
export class StorefrontCatalogController {
  constructor(private readonly catalog: StorefrontCatalogService) {}

  @Get('categories')
  @Header('Cache-Control', 'no-store')
  listCategories(@Param('storefront') identifier: string) {
    return this.catalog.listCategories(identifier);
  }

  @Get('products')
  @Header('Cache-Control', 'no-store')
  listProducts(
    @Param('storefront') identifier: string,
    @Query() query: StorefrontCatalogQueryDto,
  ) {
    return this.catalog.listProducts(identifier, query);
  }

  @Get('products/:productId')
  @Header('Cache-Control', 'no-store')
  getProduct(
    @Param('storefront') identifier: string,
    @Param('productId', new ParsePositiveBigIntIdPipe('productId'))
    productId: bigint,
  ) {
    return this.catalog.getProduct(identifier, productId);
  }
}
