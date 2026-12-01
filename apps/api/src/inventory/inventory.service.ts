import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { StockMovement } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { OpeningStockDto } from './dto/opening-stock.dto';

const MOVEMENTS_PAGE_SIZE = 50;

@Injectable()
export class InventoryService {
  constructor(private readonly prisma: PrismaService) {}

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
      const [store] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status::text FROM stores WHERE id = ${storeId} FOR SHARE
      `;
      if (!store) throw new NotFoundException('Store not found');
      if (store.status !== 'active') throw new ForbiddenException('Store is suspended');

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
  };
}
