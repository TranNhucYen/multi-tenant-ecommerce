import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { CreateStoreDto } from './dto/create-store.dto';
import { StoresService } from './stores.service';
import {
  RequirePermissions,
  SkipStorePermissionCheck,
} from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { UpdateStoreSettingsDto } from './dto/update-store-settings.dto';
import { CreatePaymentMethodDto } from './dto/create-payment-method.dto';

type AuthenticatedRequest = Request & { authUser: AuthenticatedUser };

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Post()
  @SkipStorePermissionCheck()
  create(@Req() request: AuthenticatedRequest, @Body() data: CreateStoreDto) {
    return this.storesService.create(request.authUser, data);
  }

  @Get('mine')
  @SkipStorePermissionCheck()
  findMine(@Req() request: AuthenticatedRequest) {
    return this.storesService.findMine(request.authUser);
  }

  @Get(':storeId/payment-methods')
  @RequirePermissions('purchase:pay')
  listPaymentMethods(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
  ) {
    return this.storesService.listPaymentMethods(storeId);
  }

  @Post(':storeId/payment-methods')
  @RequirePermissions('payment_method:manage')
  createPaymentMethod(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Body() data: CreatePaymentMethodDto,
  ) {
    return this.storesService.createPaymentMethod(storeId, data);
  }

  @Get(':storeId/settings')
  @RequirePermissions('store:update_settings')
  getSettings(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
  ) {
    return this.storesService.getSettings(storeId);
  }

  @Patch(':storeId/settings')
  @RequirePermissions('store:update_settings')
  updateSettings(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Body() data: UpdateStoreSettingsDto,
  ) {
    return this.storesService.updateSettings(storeId, data);
  }
}
