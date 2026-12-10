import { Controller, Get, Header, Param } from '@nestjs/common';
import { StorefrontService } from './storefront.service';

@Controller('storefront/:storefront')
export class StorefrontController {
  constructor(private readonly storefront: StorefrontService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  getPublicStatus(@Param('storefront') identifier: string) {
    return this.storefront.getPublicStatus(identifier);
  }
}
