import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import {
  AdminSupportTicketsController,
  SupportTicketsController,
} from './support-tickets.controller';
import { SupportTicketsService } from './support-tickets.service';

@Module({
  imports: [AuthModule, AuthorizationModule, PrismaModule],
  controllers: [SupportTicketsController, AdminSupportTicketsController],
  providers: [SupportTicketsService],
})
export class SupportTicketsModule {}
