import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthorizationModule } from '../authorization/authorization.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CashLedgerController } from './cash-ledger.controller';
import { CashLedgerService } from './cash-ledger.service';

@Module({
  imports: [AuthModule, AuthorizationModule, PrismaModule],
  controllers: [CashLedgerController],
  providers: [CashLedgerService],
})
export class CashLedgerModule {}
