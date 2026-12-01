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
import { AuthorizationService } from './authorization.service';
import { RequirePermissions } from './decorators/require-permissions.decorator';
import { AddStoreMemberDto } from './dto/add-store-member.dto';
import { ChangeMemberRoleDto } from './dto/change-member-role.dto';
import { ChangeMemberStatusDto } from './dto/change-member-status.dto';
import { PermissionsGuard } from './guards/permission.guard';
import {
  parsePositiveBigIntId,
  ParsePositiveBigIntIdPipe,
} from './pipes/positive-bigint-id.pipe';

type AuthenticatedRequest = Request & { authUser: AuthenticatedUser };

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/members')
export class StoreMembersController {
  constructor(private readonly authorizationService: AuthorizationService) {}

  @Get()
  @RequirePermissions('staff:manage')
  list(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
  ) {
    return this.authorizationService.listMembers(storeId);
  }

  @Post()
  @RequirePermissions('staff:manage')
  add(
    @Req() request: AuthenticatedRequest,
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Body() data: AddStoreMemberDto,
  ) {
    return this.authorizationService.addMember(
      request.authUser.id,
      storeId,
      parsePositiveBigIntId(data.userId, 'userId'),
      parsePositiveBigIntId(data.roleId, 'roleId'),
    );
  }

  @Patch(':userId/role')
  @RequirePermissions('staff:manage')
  changeRole(
    @Req() request: AuthenticatedRequest,
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('userId', new ParsePositiveBigIntIdPipe('userId')) userId: bigint,
    @Body() data: ChangeMemberRoleDto,
  ) {
    return this.authorizationService.changeMemberRole(
      request.authUser.id,
      storeId,
      userId,
      parsePositiveBigIntId(data.roleId, 'roleId'),
    );
  }

  @Patch(':userId/status')
  @RequirePermissions('staff:manage')
  changeStatus(
    @Req() request: AuthenticatedRequest,
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('userId', new ParsePositiveBigIntIdPipe('userId')) userId: bigint,
    @Body() data: ChangeMemberStatusDto,
  ) {
    return this.authorizationService.changeMemberStatus(
      request.authUser.id,
      storeId,
      userId,
      data.status,
    );
  }
}
