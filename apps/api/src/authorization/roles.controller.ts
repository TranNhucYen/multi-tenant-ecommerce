import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { AuthorizationService } from './authorization.service';
import { RequirePermissions } from './decorators/require-permissions.decorator';
import { CreateRoleDto } from './dto/create-role.dto';
import { ReplaceRolePermissionsDto } from './dto/replace-role-permissions.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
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
@Controller('stores/:storeId')
export class RolesController {
  constructor(private readonly authorizationService: AuthorizationService) {}

  @Get('permissions')
  @RequirePermissions('role:manage')
  listPermissionCatalog() {
    return this.authorizationService.listPermissionCatalog();
  }

  @Get('roles')
  @RequirePermissions('role:manage')
  listRoles(@Param('storeId') storeId: string) {
    return this.authorizationService.listRoles(parseId(storeId, 'storeId'));
  }

  @Post('roles')
  @RequirePermissions('role:manage')
  createRole(
    @Req() request: AuthenticatedRequest,
    @Param('storeId') storeId: string,
    @Body() data: CreateRoleDto,
  ) {
    return this.authorizationService.createRole(
      request.authUser.id,
      parseId(storeId, 'storeId'),
      data.name,
      data.permissions,
    );
  }

  @Patch('roles/:roleId')
  @RequirePermissions('role:manage')
  updateRoleName(
    @Req() request: AuthenticatedRequest,
    @Param('storeId') storeId: string,
    @Param('roleId') roleId: string,
    @Body() data: UpdateRoleDto,
  ) {
    return this.authorizationService.updateRoleName(
      request.authUser.id,
      parseId(storeId, 'storeId'),
      parseId(roleId, 'roleId'),
      data.name,
    );
  }

  @Put('roles/:roleId/permissions')
  @RequirePermissions('role:manage')
  replaceRolePermissions(
    @Req() request: AuthenticatedRequest,
    @Param('storeId') storeId: string,
    @Param('roleId') roleId: string,
    @Body() data: ReplaceRolePermissionsDto,
  ) {
    return this.authorizationService.replaceRolePermissions(
      request.authUser.id,
      parseId(storeId, 'storeId'),
      parseId(roleId, 'roleId'),
      data.permissions,
    );
  }

  @Delete('roles/:roleId')
  @RequirePermissions('role:manage')
  deleteRole(
    @Req() request: AuthenticatedRequest,
    @Param('storeId') storeId: string,
    @Param('roleId') roleId: string,
  ) {
    return this.authorizationService.deleteRole(
      request.authUser.id,
      parseId(storeId, 'storeId'),
      parseId(roleId, 'roleId'),
    );
  }
}
