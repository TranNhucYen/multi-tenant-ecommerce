import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PrismaService } from '../prisma/prisma.service';
import { AuthorizationService } from './authorization.service';
import { PermissionsGuard } from './guards/permission.guard';
import { RolesController } from './roles.controller';

@Module({
  imports: [AuthModule],
  controllers: [RolesController],
  providers: [AuthorizationService, PermissionsGuard, PrismaService],
  exports: [AuthorizationService, PermissionsGuard],
})
export class AuthorizationModule {}
