import {
  BadRequestException,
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

type AuthenticatedRequest = Request & { authUser: AuthenticatedUser };

function parseId(value: string, name: string): bigint {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new BadRequestException(`${name} must be a positive integer`);
  }
  return BigInt(value);
}

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/members')
export class StoreMembersController {
  constructor(private readonly authorizationService: AuthorizationService) {}

  @Get()
  @RequirePermissions('staff:manage')
  list(@Param('storeId') storeId: string) {
    return this.authorizationService.listMembers(parseId(storeId, 'storeId'));
  }

  @Post()
  @RequirePermissions('staff:manage')
  add(
    @Req() request: AuthenticatedRequest,
    @Param('storeId') storeId: string,
    @Body() data: AddStoreMemberDto,
  ) {
    return this.authorizationService.addMember(
      request.authUser.id,
      parseId(storeId, 'storeId'),
      parseId(data.userId, 'userId'),
      parseId(data.roleId, 'roleId'),
    );
  }

  @Patch(':userId/role')
  @RequirePermissions('staff:manage')
  changeRole(
    @Req() request: AuthenticatedRequest,
    @Param('storeId') storeId: string,
    @Param('userId') userId: string,
    @Body() data: ChangeMemberRoleDto,
  ) {
    return this.authorizationService.changeMemberRole(
      request.authUser.id,
      parseId(storeId, 'storeId'),
      parseId(userId, 'userId'),
      parseId(data.roleId, 'roleId'),
    );
  }

  @Patch(':userId/status')
  @RequirePermissions('staff:manage')
  changeStatus(
    @Req() request: AuthenticatedRequest,
    @Param('storeId') storeId: string,
    @Param('userId') userId: string,
    @Body() data: ChangeMemberStatusDto,
  ) {
    return this.authorizationService.changeMemberStatus(
      request.authUser.id,
      parseId(storeId, 'storeId'),
      parseId(userId, 'userId'),
      data.status,
    );
  }
}
