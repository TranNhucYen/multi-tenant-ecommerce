import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { RequirePermissions } from '../authorization/decorators/require-permissions.decorator';
import { PermissionsGuard } from '../authorization/guards/permission.guard';
import { ParsePositiveBigIntIdPipe } from '../authorization/pipes/positive-bigint-id.pipe';
import { DocumentCodeReservations } from '../common/document-code-reservations.service';
import { CreatePurchaseInvoiceDto, RecordPurchasePaymentDto } from './dto/purchase-invoice.dto';
import { PurchaseInvoicesService } from './purchase-invoices.service';

@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PermissionsGuard)
@Controller('stores/:storeId/purchase-invoices')
export class PurchaseInvoicesController {
  constructor(
    private readonly invoices: PurchaseInvoicesService,
    private readonly codes: DocumentCodeReservations,
  ) {}

  @Post('reserve-code')
  @RequirePermissions('purchase:pay')
  reserveCode(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
  ) {
    return this.codes.reserve('purchase_invoices', storeId, request.authUser.id);
  }

  @Get('by-order/:purchaseOrderId')
  @RequirePermissions('purchase:view')
  list(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('purchaseOrderId', new ParsePositiveBigIntIdPipe('purchaseOrderId')) purchaseOrderId: bigint,
  ) {
    return this.invoices.list(storeId, purchaseOrderId);
  }

  @Get(':invoiceId')
  @RequirePermissions('purchase:view')
  get(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('invoiceId', new ParsePositiveBigIntIdPipe('invoiceId')) invoiceId: bigint,
  ) {
    return this.invoices.get(storeId, invoiceId);
  }

  @Post()
  @RequirePermissions('purchase:pay')
  async create(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
    @Body() data: CreatePurchaseInvoiceDto,
  ) {
    const reserved = await this.codes.read(
      data.codeReservation,
      'purchase_invoices',
      storeId,
      request.authUser.id,
    );
    return this.invoices.create(storeId, data, reserved);
  }

  @Get(':invoiceId/payments')
  @RequirePermissions('purchase:view')
  listPayments(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('invoiceId', new ParsePositiveBigIntIdPipe('invoiceId')) invoiceId: bigint,
  ) {
    return this.invoices.listPayments(storeId, invoiceId);
  }

  @Post(':invoiceId/payments')
  @RequirePermissions('purchase:pay')
  recordPayment(
    @Param('storeId', new ParsePositiveBigIntIdPipe('storeId')) storeId: bigint,
    @Param('invoiceId', new ParsePositiveBigIntIdPipe('invoiceId')) invoiceId: bigint,
    @Req() request: Request & { authUser: AuthenticatedUser },
    @Body() data: RecordPurchasePaymentDto,
  ) {
    return this.invoices.recordPayment(storeId, invoiceId, request.authUser.id, data);
  }
}
