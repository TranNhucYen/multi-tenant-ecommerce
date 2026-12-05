import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import {
  CreatePromotionCodeDto,
  CreatePromotionDto,
  SetPromotionCodeStatusDto,
  SetPromotionStatusDto,
} from './dto/promotion.dto';
import { PromotionsService } from './promotions.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('promotion:manage')
@Controller('stores/:storeId/promotions')
export class PromotionsController {
  constructor(private readonly promotions: PromotionsService) {}

  @Get()
  list(@Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint) {
    return this.promotions.list(storeId);
  }

  @Get(':promotionId')
  get(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('promotionId', new ParsePositiveBigIntIdPipe('promotionId')) promotionId: bigint,
  ) {
    return this.promotions.get(storeId, promotionId);
  }

  @Post()
  create(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
    @Body() data: CreatePromotionDto,
  ) {
    return this.promotions.create(storeId, request.authUser.id, data);
  }

  @Patch(':promotionId/status')
  setStatus(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('promotionId', new ParsePositiveBigIntIdPipe('promotionId')) promotionId: bigint,
    @Body() data: SetPromotionStatusDto,
  ) {
    return this.promotions.setStatus(storeId, promotionId, data.status);
  }

  @Post(':promotionId/codes')
  createCode(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('promotionId', new ParsePositiveBigIntIdPipe('promotionId')) promotionId: bigint,
    @Body() data: CreatePromotionCodeDto,
  ) {
    return this.promotions.createCode(storeId, promotionId, data);
  }

  @Patch(':promotionId/codes/:codeId/status')
  setCodeStatus(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('promotionId', new ParsePositiveBigIntIdPipe('promotionId')) promotionId: bigint,
    @Param('codeId', new ParsePositiveBigIntIdPipe('codeId')) codeId: bigint,
    @Body() data: SetPromotionCodeStatusDto,
  ) {
    return this.promotions.setCodeStatus(storeId, promotionId, codeId, data.isActive);
  }
}
