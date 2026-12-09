import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { CustomerAuthService } from './customer-auth.service';
import { StorefrontService } from './storefront.service';

export type CustomerRequest = Request & {
  customerAuth: Awaited<ReturnType<CustomerAuthService['profile']>>;
};

@Injectable()
export class CustomerAccessGuard implements CanActivate {
  constructor(
    private readonly storefront: StorefrontService,
    private readonly auth: CustomerAuthService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<CustomerRequest>();
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token)
      throw new UnauthorizedException('Customer access token is required');
    const storefront = request.params['storefront'];
    if (typeof storefront !== 'string')
      throw new UnauthorizedException('Storefront is required');
    const store = await this.storefront.resolve(storefront);
    request.customerAuth = await this.auth.profile(store.id, token);
    return true;
  }
}
