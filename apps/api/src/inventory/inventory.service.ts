import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { StockMovement } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStore } from '../stores/assert-active-store';
import type { DamagedStockDto } from './dto/damaged-stock.dto';
import type { OpeningStockDto } from './dto/opening-stock.dto';
import { lockStock, readStockTime } from './stock-lock';

const MOVEMENTS_PAGE_SIZE = 50;
const LOW_STOCK_PAGE_SIZE = 50;
const damageNotePattern = /^Damaged stock [\da-f-]{36} \| /;

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

  async listLowStock(storeId: bigint, beforeVariantId?: bigint) {
    const settings = await this.prisma.storeSetting.findUnique({
      where: { storeId },
      select: { lowStockThreshold: true },
    });
    if (!settings) {
      throw new InternalServerErrorException(
        'Store settings are missing for this store.',
      );
    }

    const levels = await this.prisma.inventoryLevel.findMany({
      where: {
        storeId,
        quantity: { lte: settings.lowStockThreshold },
        variantId:
          beforeVariantId === undefined ? undefined : { lt: beforeVariantId },
      },
      select: {
        variantId: true,
        quantity: true,
        updatedAt: true,
        productVariants: {
          select: {
            name: true,
            sku: true,
            products: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: { variantId: 'desc' },
      take: LOW_STOCK_PAGE_SIZE + 1,
    });
    const items = levels
      .slice(0, LOW_STOCK_PAGE_SIZE)
      .map(({ variantId, quantity, updatedAt, productVariants }) => ({
        variantId: variantId.toString(),
        variantName: productVariants.name,
        sku: productVariants.sku,
        productId: productVariants.products.id.toString(),
        productName: productVariants.products.name,
        quantity,
        updatedAt,
      }));
    return {
      lowStockThreshold: settings.lowStockThreshold,
      items,
      nextBeforeVariantId:
        levels.length > LOW_STOCK_PAGE_SIZE ? items.at(-1)!.variantId : null,
    };
  }

  async recordDamagedStock(
    storeId: bigint,
    variantId: bigint,
    actorId: bigint,
    data: DamagedStockDto,
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        await assertActiveStore(tx, storeId);
        const stock = await lockStock(tx, storeId, [variantId]);
        const marker = `Damaged stock ${data.requestId} | `;
        const note = marker + data.reason;
        const existing = await tx.stockMovement.findFirst({
          where: {
            storeId,
            variantId,
            type: 'damaged',
            note: { startsWith: marker },
          },
        });
        if (existing) {
          if (
            existing.createdBy !== actorId ||
            existing.quantityChange !== -data.quantity ||
            existing.note !== note
          ) {
            throw new ConflictException(
              'This damage request has already been used',
            );
          }
          return { movement: toMovementResponse(existing) };
        }

        const quantityAfter = stock.get(variantId)! - data.quantity;
        if (quantityAfter < 0)
          throw new ConflictException(
            'Insufficient sellable stock for this write-off',
          );
        await tx.inventoryLevel.update({
          where: { storeId, variantId },
          data: { quantity: quantityAfter },
        });
        const movement = await tx.stockMovement.create({
          data: {
            storeId,
            variantId,
            type: 'damaged',
            quantityChange: -data.quantity,
            quantityAfter,
            note,
            createdBy: actorId,
            createdAt: await readStockTime(tx),
          },
        });
        return { movement: toMovementResponse(movement) };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }

  async getLevel(storeId: bigint, variantId: bigint) {
    const level = await this.prisma.inventoryLevel.findUnique({
      where: { variantId, storeId },
      select: { quantity: true, updatedAt: true },
    });
    if (!level) throw new NotFoundException('Inventory level not found in this store');

    return {
      storeId: storeId.toString(),
      variantId: variantId.toString(),
      ...level,
    };
  }

  async listMovements(storeId: bigint, variantId: bigint, beforeId?: bigint) {
    await this.getLevel(storeId, variantId);
    const movements = await this.prisma.stockMovement.findMany({
      where: {
        storeId,
        variantId,
        ...(beforeId === undefined ? {} : { id: { lt: beforeId } }),
      },
      orderBy: { id: 'desc' },
      take: MOVEMENTS_PAGE_SIZE + 1,
    });
    const items = movements.slice(0, MOVEMENTS_PAGE_SIZE).map(toMovementResponse);

    return {
      items,
      nextBeforeId: movements.length > MOVEMENTS_PAGE_SIZE
        ? items.at(-1)?.id ?? null
        : null,
    };
  }

  async recordOpeningStock(
    storeId: bigint,
    variantId: bigint,
    actorId: bigint,
    data: OpeningStockDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);

      // Every stock writer must lock this row before changing balance or history.
      const [level] = await tx.$queryRaw<{ quantity: number }[]>`
        SELECT quantity FROM inventory_levels
        WHERE store_id = ${storeId} AND variant_id = ${variantId}
        FOR UPDATE
      `;
      if (!level) throw new NotFoundException('Inventory level not found in this store');

      const previousMovement = await tx.stockMovement.findFirst({
        where: { storeId, variantId },
        select: { id: true },
      });
      if (level.quantity !== 0 || previousMovement) {
        throw new ConflictException('Opening stock requires zero stock and no stock movements');
      }

      const costPrice = new Prisma.Decimal(data.unitCost);
      await tx.productVariant.update({
        where: { id_storeId: { id: variantId, storeId } },
        data: { costPrice },
      });
      await tx.inventoryLevel.update({
        where: { variantId, storeId },
        data: { quantity: data.quantity },
      });
      const movement = await tx.stockMovement.create({
        data: {
          storeId,
          variantId,
          type: 'initial',
          quantityChange: data.quantity,
          quantityAfter: data.quantity,
          createdBy: actorId,
          note: data.note,
          createdAt: await readStockTime(tx),
        },
      });

      return { costPrice: costPrice.toString(), movement: toMovementResponse(movement) };
    }, { isolationLevel: 'ReadCommitted' });
  }
}

function toMovementResponse(movement: StockMovement) {
  return {
    ...movement,
    id: movement.id.toString(),
    storeId: movement.storeId.toString(),
    variantId: movement.variantId.toString(),
    referenceId: movement.referenceId?.toString() ?? null,
    createdBy: movement.createdBy?.toString() ?? null,
    note:
      movement.type === 'damaged'
        ? (movement.note?.replace(damageNotePattern, '') ?? null)
        : movement.note,
  };
}
