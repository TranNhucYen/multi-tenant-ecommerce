import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { RequirePermissions } from '../../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../../authorization/pipes/positive-bigint-id.pipe';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { CategoriesService } from './categories.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  @RequirePermissions('product:view')
  list(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
  ) {
    return this.categoriesService.list(storeId);
  }

  @Post()
  @RequirePermissions('category:manage')
  create(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Body() data: CreateCategoryDto,
  ) {
    return this.categoriesService.create(storeId, data.name);
  }

  @Patch(':categoryId')
  @RequirePermissions('category:manage')
  rename(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('categoryId', new ParsePositiveBigIntIdPipe('categoryId')) categoryId: bigint,
    @Body() data: UpdateCategoryDto,
  ) {
    return this.categoriesService.rename(storeId, categoryId, data.name);
  }

  @Delete(':categoryId')
  @RequirePermissions('category:manage')
  delete(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('categoryId', new ParsePositiveBigIntIdPipe('categoryId')) categoryId: bigint,
  ) {
    return this.categoriesService.delete(storeId, categoryId);
  }
}
