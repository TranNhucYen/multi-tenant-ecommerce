import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { CashLedgerService } from './cash-ledger.service';
import {
  CashLedgerQueryDto,
  RecordCashEntryDto,
  ReverseCashEntryDto,
  SaveCashCategoryDto,
  TransferCashDto,
} from './dto/cash-ledger.dto';

const storeIdPipe = new ParsePositiveBigIntIdPipe('storeId');
const categoryIdPipe = new ParsePositiveBigIntIdPipe('categoryId');
const entryIdPipe = new ParsePositiveBigIntIdPipe('entryId');
type AuthenticatedRequest = Request & { authUser: AuthenticatedUser };

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/cash-ledger')
export class CashLedgerController {
  constructor(private readonly ledger: CashLedgerService) {}

  @Get()
  @RequirePermissions('cash:view')
  list(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Query() query: CashLedgerQueryDto,
  ) {
    return this.ledger.list(storeId, query);
  }

  @Get('balances')
  @RequirePermissions('cash:view')
  balances(@Param('storeId', storeIdPipe) storeId: bigint) {
    return this.ledger.balances(storeId);
  }

  @Get('categories')
  @RequirePermissions('cash:view')
  categories(@Param('storeId', storeIdPipe) storeId: bigint) {
    return this.ledger.listCategories(storeId);
  }

  @Post('categories')
  @RequirePermissions('cash:manage')
  createCategory(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Body() data: SaveCashCategoryDto,
  ) {
    return this.ledger.createCategory(storeId, data);
  }

  @Patch('categories/:categoryId')
  @RequirePermissions('cash:manage')
  renameCategory(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('categoryId', categoryIdPipe) categoryId: bigint,
    @Body() data: SaveCashCategoryDto,
  ) {
    return this.ledger.renameCategory(storeId, categoryId, data);
  }

  @Post('entries')
  @RequirePermissions('cash:manage')
  record(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: RecordCashEntryDto,
  ) {
    return this.ledger.record(storeId, request.authUser.id, data);
  }

  @Post('entries/:entryId/reverse')
  @HttpCode(200)
  @RequirePermissions('cash:manage')
  reverse(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Param('entryId', entryIdPipe) entryId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: ReverseCashEntryDto,
  ) {
    return this.ledger.reverse(storeId, entryId, request.authUser.id, data);
  }

  @Post('transfers')
  @RequirePermissions('cash:manage')
  transfer(
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: TransferCashDto,
  ) {
    return this.ledger.transfer(storeId, request.authUser.id, data);
  }
}
