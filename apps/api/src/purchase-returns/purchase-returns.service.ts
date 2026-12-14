import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createWithGeneratedCode, type DocumentNumbering } from '../common/document-code';
import { Prisma, type CashTransaction, type PurchaseReturn } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { readStockTime } from '../inventory/stock-lock';
import { assertActivePaymentMethod, listActivePaymentMethods } from '../stores/assert-active-payment-method';
import { assertActiveStore, lockStoreStatus } from '../stores/assert-active-store';
import type { CreatePurchaseReturnDto, RecordPurchaseReturnRefundDto } from './dto/purchase-return.dto';

const returnInclude = {
  purchaseReturnItems: { orderBy: { variantId: 'asc' } },
} satisfies Prisma.PurchaseReturnInclude;

const maxInventoryQuantity = 2_147_483_647;
const maxDocumentAmount = '9999999999999.99';

@Injectable()
export class PurchaseReturnsService {
  constructor(private readonly prisma: PrismaService) {}

  listRefundPaymentMethods(storeId: bigint) {
    return listActivePaymentMethods(this.prisma, storeId);
  }

  async list(storeId: bigint) {
    const returns = await this.prisma.purchaseReturn.findMany({
      where: { storeId },
      orderBy: { id: 'desc' },
    });
    return returns.map(toReturnResponse);
  }

  async get(storeId: bigint, returnId: bigint) {
    const purchaseReturn = await this.prisma.purchaseReturn.findUnique({
      where: { id_storeId: { id: returnId, storeId } },
      include: returnInclude,
    });
    if (!purchaseReturn) throw new NotFoundException('Purchase return not found in this store');

    const refunds = await this.prisma.cashTransaction.findMany({
      where: refundFilter(storeId, returnId),
      orderBy: { id: 'asc' },
    });
    const refundedAmount = refunds.reduce(
      (sum, refund) => sum.add(refund.amount), new Prisma.Decimal(0),
    );
    return {
      ...toReturnDetail(purchaseReturn),
      refundedAmount: refundedAmount.toString(),
      refunds: refunds.map(toRefundResponse),
    };
  }

  async create(
    storeId: bigint,
    actorId: bigint,
    data: CreatePurchaseReturnDto,
    reserved?: DocumentNumbering,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const supplierId = BigInt(data.supplierId);
      const supplier = await tx.supplier.findUnique({
        where: { id_storeId: { id: supplierId, storeId } },
        select: { id: true },
      });
      if (!supplier) throw new NotFoundException('Supplier not found in this store');

      const units = await tx.variantUnit.findMany({
        where: { storeId, id: { in: data.items.map((item) => BigInt(item.variantUnitId)) } },
        select: { id: true, variantId: true, conversionRate: true, units: { select: { name: true } } },
      });
      const unitsById = new Map(units.map((unit) => [unit.id, unit]));
      let totalAmount = new Prisma.Decimal(0);
      const items = data.items.map((item) => {
        const variantId = BigInt(item.variantId);
        const unit = unitsById.get(BigInt(item.variantUnitId));
        if (!unit || unit.variantId !== variantId) {
          throw new NotFoundException('Unit does not belong to the product variant in this store');
        }
        if (item.quantity > Math.floor(maxInventoryQuantity / unit.conversionRate)) {
          throw new BadRequestException('Return quantity exceeds the supported inventory range');
        }
        const unitCost = new Prisma.Decimal(item.unitCost);
        totalAmount = totalAmount.add(unitCost.mul(item.quantity));
        return {
          variantId,
          unitName: unit.units.name,
          conversionRate: unit.conversionRate,
          quantity: item.quantity,
          unitCost,
        };
      });
      if (totalAmount.gt(maxDocumentAmount)) {
        throw new BadRequestException('Return total exceeds the supported amount');
      }

      const fields = { storeId, supplierId, reason: data.reason, totalAmount, createdBy: actorId };
      const purchaseReturnItems = { create: items };
      if (!reserved && data.code) {
        const purchaseReturn = await tx.purchaseReturn.create({
          data: { ...fields, code: data.code, purchaseReturnItems },
          include: returnInclude,
        });
        return toReturnDetail(purchaseReturn);
      }
      const draft = await createWithGeneratedCode(tx, 'purchase_returns', (numbering) =>
        tx.purchaseReturn.createManyAndReturn({
          data: { ...fields, ...numbering },
          skipDuplicates: true,
        }),
        reserved,
      );
      const purchaseReturn = await tx.purchaseReturn.update({
        where: { id_storeId: { id: draft.id, storeId } },
        data: { purchaseReturnItems },
        include: returnInclude,
      });
      return toReturnDetail(purchaseReturn);
    });
  }

  async complete(storeId: bigint, returnId: bigint, actorId: bigint) {
    return this.prisma.$transaction(async (tx) => {
      await lockStoreStatus(tx, storeId);
      const document = await lockReturn(tx, storeId, returnId);
      if (document.status !== 'draft') {
        throw new ConflictException('Only draft purchase returns can be completed');
      }

      // Update balances in variant ID order, matching the lock order used by receipts.
      const items = await tx.purchaseReturnItem.findMany({
        where: { storeId, purchaseReturnId: returnId },
        orderBy: { variantId: 'asc' },
      });
      if (items.length === 0) throw new ConflictException('Purchase return has no items');
      for (const item of items) {
        const quantity = item.quantity * item.conversionRate;
        if (!Number.isSafeInteger(quantity) || quantity > maxInventoryQuantity) {
          throw new ConflictException('Return quantity exceeds the supported inventory range');
        }
        // Check and deduct stock in one write. Supplier credit does not change MAC.
        const [level] = await tx.inventoryLevel.updateManyAndReturn({
          where: { storeId, variantId: item.variantId, quantity: { gte: quantity } },
          data: { quantity: { decrement: quantity } },
          select: { quantity: true },
        });
        if (!level) {
          throw new ConflictException(`Insufficient stock for variant ${item.variantId}`);
        }
        await tx.stockMovement.create({
          data: {
            storeId,
            variantId: item.variantId,
            type: 'purchase_return_out',
            createdAt: await readStockTime(tx),
            quantityChange: -quantity,
            quantityAfter: level.quantity,
            referenceType: 'purchase_return',
            referenceId: returnId,
            createdBy: actorId,
          },
        });
      }

      const completed = await tx.purchaseReturn.update({
        where: { id_storeId: { id: returnId, storeId } },
        data: { status: 'completed' },
        include: returnInclude,
      });
      return toReturnDetail(completed);
    }, { isolationLevel: 'ReadCommitted' });
  }

  async recordRefund(storeId: bigint, returnId: bigint, actorId: bigint, data: RecordPurchaseReturnRefundDto) {
    return this.prisma.$transaction(async (tx) => {
      await lockStoreStatus(tx, storeId);
      const document = await lockReturn(tx, storeId, returnId);
      if (document.status !== 'completed') {
        throw new ConflictException('Complete the purchase return before recording a refund');
      }
      const reference = refundFilter(storeId, returnId);
      const totals = await tx.cashTransaction.aggregate({
        where: reference,
        _sum: { amount: true },
      });
      const refunded = totals._sum.amount ?? new Prisma.Decimal(0);
      // A retried request with an old total cannot record the same refund twice.
      if (!refunded.eq(data.expectedRefundedAmount)) {
        throw new ConflictException('Refunded amount changed. Reload the purchase return.');
      }
      const amount = new Prisma.Decimal(data.amount);
      const refundedAmount = refunded.add(amount);
      if (refundedAmount.gt(document.total_amount)) {
        throw new ConflictException('Refund exceeds the outstanding return amount');
      }
      const paymentMethodId = BigInt(data.paymentMethodId);
      await assertActivePaymentMethod(tx, storeId, paymentMethodId);
      const refund = await tx.cashTransaction.create({
        data: { ...reference, paymentMethodId, amount, createdBy: actorId, note: data.note },
      });
      return { refund: toRefundResponse(refund), refundedAmount: refundedAmount.toString() };
    }, { isolationLevel: 'ReadCommitted' });
  }
}

async function lockReturn(tx: Prisma.TransactionClient, storeId: bigint, returnId: bigint) {
  const [document] = await tx.$queryRaw<{ status: string; total_amount: Prisma.Decimal }[]>`
    SELECT status::text, total_amount FROM purchase_returns
    WHERE id = ${returnId} AND store_id = ${storeId}
    FOR UPDATE
  `;
  if (!document) throw new NotFoundException('Purchase return not found in this store');
  return document;
}

function refundFilter(storeId: bigint, returnId: bigint) {
  return { storeId, type: 'receipt', referenceType: 'purchase_return', referenceId: returnId } as const;
}

function toReturnResponse(document: PurchaseReturn) {
  return {
    id: document.id.toString(),
    storeId: document.storeId.toString(),
    supplierId: document.supplierId.toString(),
    createdBy: document.createdBy.toString(),
    code: document.code,
    status: document.status,
    reason: document.reason,
    totalAmount: document.totalAmount.toString(),
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  };
}

function toReturnDetail(document: Prisma.PurchaseReturnGetPayload<{ include: typeof returnInclude }>) {
  return {
    ...toReturnResponse(document),
    items: document.purchaseReturnItems.map((item) => ({
      id: item.id.toString(),
      variantId: item.variantId.toString(),
      unitName: item.unitName,
      conversionRate: item.conversionRate,
      quantity: item.quantity,
      unitCost: item.unitCost.toString(),
    })),
  };
}

function toRefundResponse(refund: CashTransaction) {
  return {
    id: refund.id.toString(),
    paymentMethodId: refund.paymentMethodId.toString(),
    amount: refund.amount.toString(),
    note: refund.note,
    occurredAt: refund.occurredAt,
    createdBy: refund.createdBy?.toString() ?? null,
  };
}
