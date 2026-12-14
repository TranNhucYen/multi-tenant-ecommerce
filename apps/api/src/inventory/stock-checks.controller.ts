import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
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
import { DocumentCodeReservations } from '../common/document-code-reservations.service';
import {
  CreateStockCheckDto,
  ListStockChecksDto,
  RecordStockCountDto,
  StartStockCountDto,
} from './dto/stock-check.dto';
import { StockChecksService } from './stock-checks.service';

type AuthenticatedRequest = Request & { authUser: AuthenticatedUser };

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('stock_check:manage')
@Controller('stores/:storeId/stock-checks')
export class StockChecksController {
  constructor(
    private readonly checks: StockChecksService,
    private readonly codes: DocumentCodeReservations,
  ) {}

  @Post('reserve-code')
  reserveCode(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.codes.reserve('stock_checks', storeId, request.authUser.id);
  }

  @Get()
  list(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Query() query: ListStockChecksDto,
  ) {
    return this.checks.list(storeId, query);
  }

  @Get(':checkId')
  get(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('checkId', new ParsePositiveBigIntIdPipe('checkId')) checkId: bigint,
  ) {
    return this.checks.get(storeId, checkId);
  }

  @Post()
  async create(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() request: AuthenticatedRequest,
    @Body() data: CreateStockCheckDto,
  ) {
    const reserved = await this.codes.read(
      data.codeReservation,
      'stock_checks',
      storeId,
      request.authUser.id,
    );
    return this.checks.create(storeId, request.authUser.id, data, reserved);
  }

  @Put(':checkId/items/:variantId/start')
  startCount(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('checkId', new ParsePositiveBigIntIdPipe('checkId')) checkId: bigint,
    @Param('variantId', new ParsePositiveBigIntIdPipe('variantId'))
    variantId: bigint,
    @Body() data: StartStockCountDto,
  ) {
    return this.checks.startCount(storeId, checkId, variantId, data);
  }

  @Put(':checkId/items/:variantId/count')
  recordCount(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('checkId', new ParsePositiveBigIntIdPipe('checkId')) checkId: bigint,
    @Param('variantId', new ParsePositiveBigIntIdPipe('variantId'))
    variantId: bigint,
    @Body() data: RecordStockCountDto,
  ) {
    return this.checks.recordCount(storeId, checkId, variantId, data);
  }

  @Post(':checkId/complete')
  complete(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('checkId', new ParsePositiveBigIntIdPipe('checkId')) checkId: bigint,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.checks.complete(storeId, checkId, request.authUser.id);
  }

  @Post(':checkId/cancel')
  cancel(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('checkId', new ParsePositiveBigIntIdPipe('checkId')) checkId: bigint,
  ) {
    return this.checks.cancel(storeId, checkId);
  }
}
