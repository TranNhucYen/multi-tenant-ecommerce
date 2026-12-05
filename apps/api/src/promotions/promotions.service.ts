import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Promotion, type PromotionCode } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { assertActiveStore } from '../stores/assert-active-store';
import {
  type CreatePromotionCodeDto,
  type CreatePromotionDto,
  type SetPromotionStatusDto,
  wholeAmountPattern,
} from './dto/promotion.dto';

const detailInclude = {
  promotionProducts: { select: { productId: true }, orderBy: { productId: 'asc' } },
  promotionCodes: { orderBy: { id: 'asc' } },
} satisfies Prisma.PromotionInclude;

@Injectable()
export class PromotionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(storeId: bigint) {
    const promotions = await this.prisma.promotion.findMany({
      where: { storeId },
      orderBy: { id: 'desc' },
    });
    return promotions.map(toPromotionResponse);
  }

  async get(storeId: bigint, promotionId: bigint) {
    const promotion = await this.prisma.promotion.findUnique({
      where: { id_storeId: { id: promotionId, storeId } },
      include: detailInclude,
    });
    if (!promotion) throw new NotFoundException('Promotion not found in this store');
    return toPromotionDetail(promotion);
  }

  async create(storeId: bigint, actorId: bigint, data: CreatePromotionDto) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const settings = await tx.storeSetting.findUnique({
        where: { storeId },
        select: { currencyCode: true },
      });
      if (!settings) {
        throw new InternalServerErrorException('Store settings are missing for this store.');
      }
      if (settings.currencyCode.toUpperCase() === 'VND') {
        assertWholeVndAmounts(data);
      }

      const productIds = (data.productIds ?? []).map((id) => BigInt(id));
      if (productIds.length > 0) {
        const productCount = await tx.product.count({
          where: { storeId, id: { in: productIds } },
        });
        if (productCount !== productIds.length) {
          throw new NotFoundException('One or more products were not found in this store');
        }
      }
      const promotion = await tx.promotion.create({
        data: {
          storeId,
          createdBy: actorId,
          name: data.name,
          description: data.description,
          scope: data.scope,
          discountType: data.discountType,
          discountValue: new Prisma.Decimal(data.discountValue),
          maxDiscountAmount: data.maxDiscountAmount,
          minOrderAmount: data.minOrderAmount,
          startsAt: new Date(data.startsAt),
          endsAt: new Date(data.endsAt),
          isPublic: data.isPublic,
          promotionProducts: { create: productIds.map((productId) => ({ productId })) },
        },
        include: detailInclude,
      });
      return toPromotionDetail(promotion);
    });
  }

  async setStatus(storeId: bigint, promotionId: bigint, status: SetPromotionStatusDto['status']) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const [promotion] = await tx.promotion.updateManyAndReturn({
        where: {
          id: promotionId,
          storeId,
          ...(status === 'active' ? { endsAt: { gt: new Date() } } : {}),
        },
        data: { status },
      });
      if (promotion) return toPromotionResponse(promotion);

      const exists = await tx.promotion.findUnique({
        where: { id_storeId: { id: promotionId, storeId } },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Promotion not found in this store');
      throw new ConflictException('An expired promotion cannot be activated');
    }, { isolationLevel: 'ReadCommitted' });
  }

  async createCode(storeId: bigint, promotionId: bigint, data: CreatePromotionCodeDto) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const promotion = await tx.promotion.findUnique({
        where: { id_storeId: { id: promotionId, storeId } },
        select: { id: true },
      });
      if (!promotion) throw new NotFoundException('Promotion not found in this store');

      // The normalized code is protected by the store's unique index.
      const code = data.code.trim().toUpperCase();
      const existing = await tx.promotionCode.findFirst({
        where: { storeId, code: { equals: code, mode: 'insensitive' } },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Promotion code already exists in this store');
      return toCodeResponse(await tx.promotionCode.create({
        data: {
          storeId,
          promotionId,
          code,
          usageLimit: data.usageLimit,
          usageLimitPerCustomer: data.usageLimitPerCustomer,
        },
      }));
    });
  }

  async setCodeStatus(storeId: bigint, promotionId: bigint, codeId: bigint, isActive: boolean) {
    return this.prisma.$transaction(async (tx) => {
      await assertActiveStore(tx, storeId);
      const [code] = await tx.promotionCode.updateManyAndReturn({
        where: { storeId, promotionId, id: codeId },
        data: { isActive },
      });
      if (!code) throw new NotFoundException('Code not found for this promotion in this store');
      return toCodeResponse(code);
    });
  }
}

function assertWholeVndAmounts(data: CreatePromotionDto) {
  const amounts = {
    minOrderAmount: data.minOrderAmount,
    maxDiscountAmount: data.maxDiscountAmount,
    discountValue: data.discountType === 'fixed_amount' ? data.discountValue : undefined,
  };
  for (const [field, amount] of Object.entries(amounts)) {
    if (amount !== undefined && !wholeAmountPattern.test(amount)) {
      throw new BadRequestException(`${field} must be a whole amount for VND`);
    }
  }
}

function toPromotionResponse(promotion: Promotion) {
  return {
    ...promotion,
    id: promotion.id.toString(),
    storeId: promotion.storeId.toString(),
    createdBy: promotion.createdBy.toString(),
    discountValue: promotion.discountValue.toString(),
    maxDiscountAmount: promotion.maxDiscountAmount?.toString() ?? null,
    minOrderAmount: promotion.minOrderAmount.toString(),
  };
}

function toPromotionDetail(promotion: Prisma.PromotionGetPayload<{ include: typeof detailInclude }>) {
  const { promotionProducts, promotionCodes, ...record } = promotion;
  return {
    ...toPromotionResponse(record),
    productIds: promotionProducts.map(({ productId }) => productId.toString()),
    codes: promotionCodes.map(toCodeResponse),
  };
}

function toCodeResponse(code: PromotionCode) {
  return {
    ...code,
    id: code.id.toString(),
    storeId: code.storeId.toString(),
    promotionId: code.promotionId.toString(),
  };
}
