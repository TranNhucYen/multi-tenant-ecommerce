import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { CreateStoreDto } from './dto/create-store.dto';
import { StoresService } from './stores.service';
import { SkipStorePermissionCheck } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';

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
}
