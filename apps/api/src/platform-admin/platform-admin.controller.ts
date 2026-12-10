import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import {
  PlatformAuditQueryDto,
  PlatformListQueryDto,
  SetPlatformStoreStatusDto,
  SetPlatformUserStatusDto,
} from './dto/platform-admin.dto';
import {
  PlatformAdminGuard,
  type PlatformAdminRequest,
} from './platform-admin.guard';
import { PlatformAdminService } from './platform-admin.service';

const userIdPipe = new ParsePositiveBigIntIdPipe('userId');
const storeIdPipe = new ParsePositiveBigIntIdPipe('storeId');

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
@Controller('admin')
export class PlatformAdminController {
  constructor(private readonly admin: PlatformAdminService) {}

  @Get('users')
  users(
    @Req() { authUser }: PlatformAdminRequest,
    @Query() query: PlatformListQueryDto,
  ) {
    return this.admin.listUsers(authUser, query);
  }

  @Get('stores')
  stores(@Query() query: PlatformListQueryDto) {
    return this.admin.listStores(query);
  }

  @Get('audit-logs')
  auditLogs(
    @Req() { authUser }: PlatformAdminRequest,
    @Query() query: PlatformAuditQueryDto,
  ) {
    return this.admin.listAuditLogs(authUser, query);
  }

  @Patch('users/:userId/status')
  setUserStatus(
    @Req() { authUser }: PlatformAdminRequest,
    @Param('userId', userIdPipe) userId: bigint,
    @Body() data: SetPlatformUserStatusDto,
  ) {
    return this.admin.setUserStatus(authUser.id, userId, data);
  }

  @Patch('stores/:storeId/status')
  setStoreStatus(
    @Req() { authUser }: PlatformAdminRequest,
    @Param('storeId', storeIdPipe) storeId: bigint,
    @Body() data: SetPlatformStoreStatusDto,
  ) {
    return this.admin.setStoreStatus(authUser.id, storeId, data);
  }
}
