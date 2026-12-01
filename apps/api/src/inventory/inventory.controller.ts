import { Body, Controller, Get, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { OpeningStockDto } from './dto/opening-stock.dto';
import { StockMovementsQueryDto } from './dto/stock-movements-query.dto';
import { InventoryService } from './inventory.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/inventory/:variantId')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  @RequirePermissions('inventory:view')
  getLevel(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('variantId', new ParsePositiveBigIntIdPipe('variantId')) variantId: bigint,
  ) {
    return this.inventoryService.getLevel(storeId, variantId);
  }

  @Get('movements')
  @RequirePermissions('inventory:view')
  listMovements(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('variantId', new ParsePositiveBigIntIdPipe('variantId')) variantId: bigint,
    @Query() query: StockMovementsQueryDto,
  ) {
    const beforeId = query.beforeId === undefined ? undefined : BigInt(query.beforeId);
    return this.inventoryService.listMovements(storeId, variantId, beforeId);
  }

  @Post('opening-stock')
  @RequirePermissions('inventory:adjust')
  recordOpeningStock(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('variantId', new ParsePositiveBigIntIdPipe('variantId')) variantId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
    @Body() data: OpeningStockDto,
  ) {
    return this.inventoryService.recordOpeningStock(storeId, variantId, request.authUser.id, data);
  }
}
