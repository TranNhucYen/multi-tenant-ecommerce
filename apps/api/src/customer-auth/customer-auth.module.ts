import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from '../prisma/prisma.module';
import { CustomerAccessGuard } from './customer-access.guard';
import { CustomerAuthController } from './customer-auth.controller';
import { CustomerAuthService } from './customer-auth.service';
import { CustomerTokensService } from './customer-tokens.service';
import { StorefrontController } from './storefront.controller';
import { StorefrontService } from './storefront.service';

@Module({
  imports: [JwtModule.register({}), PrismaModule],
  controllers: [CustomerAuthController, StorefrontController],
  providers: [
    CustomerAccessGuard,
    CustomerAuthService,
    CustomerTokensService,
    StorefrontService,
  ],
  exports: [CustomerAccessGuard, CustomerAuthService, StorefrontService],
})
export class CustomerAuthModule {}
