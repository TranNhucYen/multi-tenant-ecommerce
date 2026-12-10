import { Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { StoresController } from './stores.controller';
import { StoresService } from './stores.service';
import { StoreDomainsService } from './store-domains.service';

@Module({
  imports: [AuthModule, AuthorizationModule],
  controllers: [StoresController],
  providers: [StoresService, StoreDomainsService, PrismaService],
})
export class StoresModule {}
