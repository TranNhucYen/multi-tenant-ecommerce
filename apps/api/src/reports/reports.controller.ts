import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { ReportRangeDto } from './dto/report-range.dto';
import { ReportsService } from './reports.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermissions('report:view')
@Controller('stores/:storeId/reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  read(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Query() range: ReportRangeDto,
  ) {
    return this.reports.read(storeId, range);
  }
}
