import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  type CashCategory,
  type CashTransaction,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertActivePaymentMethod } from '../stores/assert-active-payment-method';
import { assertActiveStore, lockStoreStatus } from '../stores/assert-active-store';
import { cashTransferPrefix } from './cash-ledger.constants';
import type {
  CashLedgerQueryDto,
  RecordCashEntryDto,
  ReverseCashEntryDto,
  SaveCashCategoryDto,
  TransferCashDto,
} from './dto/cash-ledger.dto';

const manualEntryPrefix = 'Manual cash entry ';

@Injectable()
export class CashLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: bigint, query: CashLedgerQueryDto) {
    const rows = await this.prisma.cashTransaction.findMany({
      where: {
        storeId,
        type: query.type,
        id: query.beforeId ? { lt: BigInt(query.beforeId) } : undefined,
        paymentMethodId: query.paymentMethodId
          ? BigInt(query.paymentMethodId)
          : undefined,
        categoryId: query.categoryId ? BigInt(query.categoryId) : undefined,
      },
      orderBy: { id: 'desc' },
      take: 51,
    });
    const entries = rows.slice(0, 50);
    return {
      entries: entries.map(toCashEntry),
      nextBeforeId: rows[50] ? entries[49]!.id.toString() : null,
    };
  }

  async balances(storeId: bigint) {
    return this.prisma.$transaction(
      async (tx) => {
        const methods = await tx.paymentMethod.findMany({
          where: { storeId },
          select: { id: true, name: true, isActive: true },
          orderBy: { id: 'asc' },
        });
        const totals = await tx.cashTransaction.groupBy({
          by: ['paymentMethodId', 'type'],
          where: { storeId },
          _sum: { amount: true },
        });
        const amounts = new Map(
          totals.map((row) => [
            `${row.paymentMethodId}:${row.type}`,
            row._sum.amount,
          ]),
        );
        return methods.map(({ id, name, isActive }) => {
          const receipts =
            amounts.get(`${id}:receipt`) ?? new Prisma.Decimal(0);
          const payments =
            amounts.get(`${id}:payment`) ?? new Prisma.Decimal(0);
          return {
            paymentMethodId: id.toString(),
            name,
            isActive,
            receipts: receipts.toString(),
            payments: payments.toString(),
            balance: receipts.sub(payments).toString(),
          };
        });
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async listCategories(storeId: bigint) {
    const rows = await this.prisma.cashCategory.findMany({
      where: { storeId },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toCashCategory);
  }

  async createCategory(storeId: bigint, data: SaveCashCategoryDto) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      return toCashCategory(
        await tx.cashCategory.create({ data: { storeId, name: data.name } }),
      );
    });
  }

  async renameCategory(
    storeId: bigint,
    categoryId: bigint,
    data: SaveCashCategoryDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      return toCashCategory(
        await tx.cashCategory.update({
          where: { id_storeId: { id: categoryId, storeId } },
          data: { name: data.name },
        }),
      );
    });
  }

  async record(storeId: bigint, actorId: bigint, data: RecordCashEntryDto) {
    const marker = `${manualEntryPrefix}${data.requestId} | `;
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        await lockCashAction(tx, storeId, marker);
        const paymentMethodId = BigInt(data.paymentMethodId);
        const categoryId = BigInt(data.categoryId);
        const note = marker + data.note;
        const existing = await findEntries(tx, storeId, marker);
        if (existing.length) {
          const [entry] = existing;
          if (
            existing.length !== 1 ||
            !entry ||
            !entry.amount.eq(data.amount) ||
            entry.paymentMethodId !== paymentMethodId ||
            entry.categoryId !== categoryId ||
            entry.type !== data.type ||
            entry.note !== note
          ) {
            throw new ConflictException(
              'Request ID already belongs to a different cash entry',
            );
          }
          return toCashEntry(entry);
        }

        await assertActivePaymentMethod(tx, storeId, paymentMethodId);
        const category = await tx.cashCategory.findUnique({
          where: { id_storeId: { id: categoryId, storeId } },
          select: { id: true },
        });
        if (!category)
          throw new NotFoundException('Cash category not found in this store');
        return toCashEntry(
          await tx.cashTransaction.create({
            data: {
              storeId,
              paymentMethodId,
              categoryId,
              type: data.type,
              amount: data.amount,
              note,
              createdBy: actorId,
            },
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async reverse(
    storeId: bigint,
    entryId: bigint,
    actorId: bigint,
    data: ReverseCashEntryDto,
  ) {
    const marker = `Cash reversal for entry ${entryId} | `;
    return this.prisma.$transaction(
      async (tx) => {
        await lockStoreStatus(tx, storeId);
        await lockCashAction(tx, storeId, marker);
        const [prior] = await findEntries(tx, storeId, marker);
        if (prior) {
          if (prior.note !== marker + data.reason)
            throw new ConflictException(
              'This cash entry has already been reversed',
            );
          return toCashEntry(prior);
        }
        const original = await tx.cashTransaction.findFirst({
          where: { storeId, id: entryId },
        });
        if (!original)
          throw new NotFoundException('Cash entry not found in this store');
        if (
          original.referenceType !== null ||
          !original.note?.startsWith(manualEntryPrefix)
        ) {
          throw new ConflictException(
            'This cash entry must be corrected through its original workflow',
          );
        }
        return toCashEntry(
          await tx.cashTransaction.create({
            data: {
              storeId,
              paymentMethodId: original.paymentMethodId,
              categoryId: original.categoryId,
              type: original.type === 'receipt' ? 'payment' : 'receipt',
              amount: original.amount,
              note: marker + data.reason,
              createdBy: actorId,
            },
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async transfer(storeId: bigint, actorId: bigint, data: TransferCashDto) {
    const marker = `${cashTransferPrefix}${data.requestId} | `;
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        await lockCashAction(tx, storeId, marker);
        const from = BigInt(data.fromPaymentMethodId);
        const to = BigInt(data.toPaymentMethodId);
        const existing = await findEntries(tx, storeId, marker);
        const note = marker + data.note;
        if (existing.length) {
          const [debit, credit] = existing;
          if (
            existing.length !== 2 ||
            !debit ||
            !credit ||
            debit.paymentMethodId !== from ||
            credit.paymentMethodId !== to ||
            debit.type !== 'payment' ||
            credit.type !== 'receipt' ||
            !debit.amount.eq(data.amount) ||
            !credit.amount.eq(data.amount) ||
            debit.note !== note ||
            credit.note !== note
          ) {
            throw new ConflictException(
              'Request ID already belongs to a different cash transfer',
            );
          }
          return { debit: toCashEntry(debit), credit: toCashEntry(credit) };
        }

        await assertActivePaymentMethod(tx, storeId, from);
        await assertActivePaymentMethod(tx, storeId, to);
        const common = {
          storeId,
          amount: data.amount,
          note,
          createdBy: actorId,
          occurredAt: new Date(),
        };
        const debit = await tx.cashTransaction.create({
          data: { ...common, type: 'payment', paymentMethodId: from },
        });
        const credit = await tx.cashTransaction.create({
          data: { ...common, type: 'receipt', paymentMethodId: to },
        });
        return { debit: toCashEntry(debit), credit: toCashEntry(credit) };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}

async function lockCashAction(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  marker: string,
) {
  const key = `cash-ledger:${storeId}:${marker}`;
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}

function findEntries(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  marker: string,
) {
  return tx.cashTransaction.findMany({
    where: {
      storeId,
      referenceType: null,
      referenceId: null,
      note: { startsWith: marker },
    },
    orderBy: { id: 'asc' },
    take: 3,
  });
}

function toCashCategory(category: CashCategory) {
  return {
    ...category,
    id: category.id.toString(),
    storeId: category.storeId.toString(),
  };
}

function toCashEntry(entry: CashTransaction) {
  return {
    ...entry,
    id: entry.id.toString(),
    storeId: entry.storeId.toString(),
    paymentMethodId: entry.paymentMethodId.toString(),
    amount: entry.amount.toString(),
    categoryId: entry.categoryId?.toString() ?? null,
    referenceId: entry.referenceId?.toString() ?? null,
    createdBy: entry.createdBy?.toString() ?? null,
  };
}
