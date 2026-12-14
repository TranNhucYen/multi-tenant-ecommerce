import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  createWithGeneratedCode,
  type DocumentNumbering,
} from '../common/document-code';
import type {
  Prisma,
  StockCheck,
  StockCheckItem,
  StockCheckStatu,
} from '../generated/prisma/client';
import { isPrismaError, PrismaErrorCode } from '../prisma/prisma-error';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStore } from '../stores/assert-active-store';
import type {
  CreateStockCheckDto,
  ListStockChecksDto,
  RecordStockCountDto,
  StartStockCountDto,
} from './dto/stock-check.dto';
import { lockStock, maxStock, readStockTime } from './stock-lock';

const PAGE_SIZE = 50;
const includeItems = {
  stockCheckItems: { orderBy: { variantId: 'asc' } },
} satisfies Prisma.StockCheckInclude;
type StockCheckDetail = Prisma.StockCheckGetPayload<{
  include: typeof includeItems;
}>;

@Injectable()
export class StockChecksService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: bigint, query: ListStockChecksDto) {
    const checks = await this.prisma.stockCheck.findMany({
      where: {
        storeId,
        status: query.status,
        id: query.beforeId ? { lt: BigInt(query.beforeId) } : undefined,
      },
      orderBy: { id: 'desc' },
      take: PAGE_SIZE + 1,
    });
    const items = checks.slice(0, PAGE_SIZE).map(toCheckResponse);
    return {
      items,
      nextBeforeId: checks.length > PAGE_SIZE ? items.at(-1)!.id : null,
    };
  }

  async get(storeId: bigint, checkId: bigint) {
    return getDetail(this.prisma, storeId, checkId);
  }

  async create(
    storeId: bigint,
    actorId: bigint,
    data: CreateStockCheckDto,
    numbering?: DocumentNumbering,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await assertActiveStore(tx, storeId);
        const fields = { storeId, createdBy: actorId, note: data.note };
        const check =
          !numbering && data.code
            ? await tx.stockCheck.create({
                data: { ...fields, code: data.code },
              })
            : await createWithGeneratedCode(
                tx,
                'stock_checks',
                (assigned) =>
                  tx.stockCheck.createManyAndReturn({
                    data: { ...fields, ...assigned },
                    skipDuplicates: true,
                  }),
                numbering,
              );
        return { ...toCheckResponse(check), items: [] };
      });
    } catch (error) {
      if (isPrismaError(error, PrismaErrorCode.UniqueConstraint)) {
        throw new ConflictException(
          'Stock check code is already in use in this store',
        );
      }
      throw error;
    }
  }

  async startCount(
    storeId: bigint,
    checkId: bigint,
    variantId: bigint,
    { restartFrom }: StartStockCountDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        assertDraft(await lockCheck(tx, storeId, checkId));
        const where = {
          stockCheckId_variantId: { stockCheckId: checkId, variantId },
        };
        const item = await tx.stockCheckItem.findUnique({ where });

        if (item && !restartFrom) return toItemResponse(item);
        if (restartFrom && item?.startedAt.toISOString() !== restartFrom) {
          throw new ConflictException(
            'The count session has changed. Reload the stock check',
          );
        }

        const levels = await lockStock(tx, storeId, [variantId]);
        const systemQuantity = levels.get(variantId)!;
        const startedAt = await readStockTime(tx);
        if (item && startedAt <= item.startedAt) {
          throw new ConflictException('Retry starting the count');
        }
        const updated = await tx.stockCheckItem.upsert({
          where,
          create: {
            storeId,
            stockCheckId: checkId,
            variantId,
            systemQuantity,
            startedAt,
          },
          update: {
            systemQuantity,
            startedAt,
            countedQuantity: null,
            countedAt: null,
            difference: null,
            note: null,
          },
        });
        return toItemResponse(updated);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async recordCount(
    storeId: bigint,
    checkId: bigint,
    variantId: bigint,
    data: RecordStockCountDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        assertDraft(await lockCheck(tx, storeId, checkId));
        const where = {
          stockCheckId_variantId: { stockCheckId: checkId, variantId },
        };
        const item = await tx.stockCheckItem.findUnique({ where });
        if (item?.startedAt.toISOString() !== data.startedAt) {
          throw new ConflictException(
            'The count session has changed. Reload the stock check',
          );
        }
        const note = data.note ?? null;
        if (item.countedAt) {
          if (
            item.countedQuantity === data.countedQuantity &&
            item.note === note
          )
            return toItemResponse(item);
          throw new ConflictException(
            'Restart the count before recording a different result',
          );
        }

        const levels = await lockStock(tx, storeId, [variantId]);
        const movement = await tx.stockMovement.findFirst({
          where: { storeId, variantId, createdAt: { gte: item.startedAt } },
          select: { id: true },
        });
        // The ledger cannot establish when the physical stock crossed the counting area.
        if (movement || levels.get(variantId) !== item.systemQuantity) {
          throw requireRecount(variantId);
        }

        const countedAt = await readStockTime(tx);
        if (countedAt < item.startedAt) throw requireRecount(variantId);
        const updated = await tx.stockCheckItem.update({
          where,
          data: {
            countedAt,
            countedQuantity: data.countedQuantity,
            difference: data.countedQuantity - item.systemQuantity,
            note,
          },
        });
        return toItemResponse(updated);
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async complete(storeId: bigint, checkId: bigint, actorId: bigint) {
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        const status = await lockCheck(tx, storeId, checkId);
        if (status === 'completed') return getDetail(tx, storeId, checkId);
        assertDraft(status);

        const items = await tx.stockCheckItem.findMany({
          where: { stockCheckId: checkId, storeId },
          orderBy: { variantId: 'asc' },
        });
        if (!items.length || items.some(({ countedAt }) => !countedAt)) {
          throw new ConflictException(
            'Count every started variant before completing the stock check',
          );
        }

        const levels = await lockStock(
          tx,
          storeId,
          items.map(({ variantId }) => variantId),
        );
        const history = await getCountHistory(tx, storeId, checkId);
        const completedAt = await readStockTime(tx);
        for (const item of items) {
          const current = levels.get(item.variantId)!;
          const movements = history.get(item.variantId);
          // An overlapping adjustment can already account for the same discrepancy.
          if (
            movements?.requires_recount ||
            BigInt(current - item.systemQuantity) !== (movements?.delta ?? 0n)
          ) {
            throw requireRecount(item.variantId);
          }

          const difference = item.difference!;
          if (difference === 0) continue;
          const quantityAfter = current + difference;
          if (quantityAfter < 0 || quantityAfter > maxStock) {
            throw new ConflictException(
              `Stock adjustment exceeds the supported range for variant ${item.variantId}`,
            );
          }

          await tx.inventoryLevel.update({
            where: { storeId, variantId: item.variantId },
            data: { quantity: quantityAfter },
          });
          await tx.stockMovement.create({
            data: {
              storeId,
              variantId: item.variantId,
              type: 'adjustment',
              quantityChange: difference,
              quantityAfter,
              referenceType: 'stock_check',
              referenceId: checkId,
              createdBy: actorId,
              createdAt: completedAt,
            },
          });
        }

        return toDetailResponse(
          await tx.stockCheck.update({
            where: { id: checkId, storeId },
            data: { status: 'completed', completedAt },
            include: includeItems,
          }),
        );
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async cancel(storeId: bigint, checkId: bigint) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const status = await lockCheck(tx, storeId, checkId);
      if (status === 'cancelled') return getDetail(tx, storeId, checkId);
      assertDraft(status);
      return toDetailResponse(
        await tx.stockCheck.update({
          where: { id: checkId, storeId },
          data: { status: 'cancelled' },
          include: includeItems,
        }),
      );
    });
  }
}

async function lockCheck(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  checkId: bigint,
) {
  const [check] = await tx.$queryRaw<{ status: StockCheckStatu }[]>`
    SELECT status::text FROM stock_checks
    WHERE id = ${checkId} AND store_id = ${storeId} FOR UPDATE
  `;
  if (!check)
    throw new NotFoundException('Stock check not found in this store');
  return check.status;
}

async function getCountHistory(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  checkId: bigint,
) {
  const rows = await tx.$queryRaw<
    { variant_id: bigint; delta: bigint; requires_recount: boolean }[]
  >`
    SELECT i.variant_id, SUM(m.quantity_change) AS delta,
      BOOL_OR(m.created_at < i.counted_at OR m.type = 'adjustment') AS requires_recount
    FROM stock_check_items i
    JOIN stock_movements m ON m.store_id = i.store_id AND m.variant_id = i.variant_id
      AND m.created_at >= i.started_at
    WHERE i.store_id = ${storeId} AND i.stock_check_id = ${checkId}
    GROUP BY i.variant_id
  `;
  return new Map(rows.map((row) => [row.variant_id, row]));
}

function assertDraft(status: StockCheckStatu) {
  if (status !== 'draft')
    throw new ConflictException('Only draft stock checks can be changed');
}

function requireRecount(variantId: bigint) {
  return new ConflictException(
    `Stock changed during or invalidated the count for variant ${variantId}. Recount this variant`,
  );
}

async function getDetail(
  prisma: Pick<Prisma.TransactionClient, 'stockCheck'>,
  storeId: bigint,
  id: bigint,
) {
  const check = await prisma.stockCheck.findUnique({
    where: { id, storeId },
    include: includeItems,
  });
  if (!check)
    throw new NotFoundException('Stock check not found in this store');
  return toDetailResponse(check);
}

function toDetailResponse({ stockCheckItems, ...check }: StockCheckDetail) {
  return {
    ...toCheckResponse(check),
    items: stockCheckItems.map(toItemResponse),
  };
}

function toCheckResponse({ id, storeId, createdBy, ...check }: StockCheck) {
  return {
    ...check,
    id: id.toString(),
    storeId: storeId.toString(),
    createdBy: createdBy.toString(),
  };
}

function toItemResponse({
  id,
  storeId,
  stockCheckId,
  variantId,
  ...item
}: StockCheckItem) {
  return {
    ...item,
    id: id.toString(),
    storeId: storeId.toString(),
    stockCheckId: stockCheckId.toString(),
    variantId: variantId.toString(),
  };
}
