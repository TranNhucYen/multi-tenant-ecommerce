import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { DocumentCodeReservationsModule } from '../common/document-code-reservations.module';
import { PrismaModule } from '../prisma/prisma.module';
import { SalesReturnsController } from './sales-returns.controller';
import { SalesReturnsService } from './sales-returns.service';

@Module({
  imports: [AuthModule, AuthorizationModule, DocumentCodeReservationsModule, PrismaModule],
  controllers: [SalesReturnsController],
  providers: [SalesReturnsService],
})
export class SalesReturnsModule {}
