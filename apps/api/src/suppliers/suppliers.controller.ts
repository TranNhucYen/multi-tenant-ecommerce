import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { SuppliersService } from './suppliers.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @RequirePermissions('supplier:manage')
  list(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
  ) {
    return this.suppliersService.list(storeId);
  }

  @Post()
  @RequirePermissions('supplier:manage')
  create(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Body() data: CreateSupplierDto,
  ) {
    return this.suppliersService.create(storeId, data);
  }
}
