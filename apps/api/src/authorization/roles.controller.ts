import {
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
import { ParsePositiveBigIntIdPipe } from './pipes/positive-bigint-id.pipe';

type AuthenticatedRequest = Request & { authUser: AuthenticatedUser };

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
  listRoles(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
  ) {
    return this.authorizationService.listRoles(storeId);
  }

  @Post('roles')
  @RequirePermissions('role:manage')
  createRole(
    @Req() request: AuthenticatedRequest,
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Body() data: CreateRoleDto,
  ) {
    return this.authorizationService.createRole(
      request.authUser.id,
      storeId,
      data.name,
      data.permissions,
    );
  }

  @Patch('roles/:roleId')
  @RequirePermissions('role:manage')
  updateRoleName(
    @Req() request: AuthenticatedRequest,
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('roleId', new ParsePositiveBigIntIdPipe('roleId')) roleId: bigint,
    @Body() data: UpdateRoleDto,
  ) {
    return this.authorizationService.updateRoleName(
      request.authUser.id,
      storeId,
      roleId,
      data.name,
    );
  }

  @Put('roles/:roleId/permissions')
  @RequirePermissions('role:manage')
  replaceRolePermissions(
    @Req() request: AuthenticatedRequest,
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('roleId', new ParsePositiveBigIntIdPipe('roleId')) roleId: bigint,
    @Body() data: ReplaceRolePermissionsDto,
  ) {
    return this.authorizationService.replaceRolePermissions(
      request.authUser.id,
      storeId,
      roleId,
      data.permissions,
    );
  }

  @Delete('roles/:roleId')
  @RequirePermissions('role:manage')
  deleteRole(
    @Req() request: AuthenticatedRequest,
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('roleId', new ParsePositiveBigIntIdPipe('roleId')) roleId: bigint,
  ) {
    return this.authorizationService.deleteRole(
      request.authUser.id,
      storeId,
      roleId,
    );
  }
}
