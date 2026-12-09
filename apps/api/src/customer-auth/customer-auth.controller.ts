import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import {
  CustomerAccessGuard,
  type CustomerRequest,
} from './customer-access.guard';
import { CustomerAuthService } from './customer-auth.service';
import {
  LoginCustomerDto,
  RefreshCustomerTokenDto,
  RegisterCustomerDto,
} from './dto/customer-auth.dto';
import { StorefrontService } from './storefront.service';

@Controller('storefront/:storefront/auth')
export class CustomerAuthController {
  constructor(
    private readonly storefront: StorefrontService,
    private readonly auth: CustomerAuthService,
  ) {}

  @Post('register')
  async register(
    @Param('storefront') identifier: string,
    @Body() data: RegisterCustomerDto,
  ) {
    const store = await this.storefront.resolve(identifier);
    return this.auth.register(store.id, data);
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Param('storefront') identifier: string,
    @Body() data: LoginCustomerDto,
  ) {
    const store = await this.storefront.resolve(identifier);
    return this.auth.login(store.id, data);
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Param('storefront') identifier: string,
    @Body() data: RefreshCustomerTokenDto,
  ) {
    const store = await this.storefront.resolve(identifier);
    return this.auth.refresh(store.id, data.refreshToken);
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(CustomerAccessGuard)
  profile(@Req() request: CustomerRequest) {
    return request.customerAuth;
  }
}
