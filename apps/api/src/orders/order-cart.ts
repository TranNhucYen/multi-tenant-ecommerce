import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { groupBaseQuantities } from './order-stock';

export type OrderLineInput = { variantUnitId: bigint; quantity: number };
export const maxOrderLines = 100;

const sellingUnitInclude = {
  units: true,
  productVariants: {
    include: {
      products: true,
      variantUnits: {
        where: { isBase: true, conversionRate: 1 },
        select: { id: true },
      },
    },
  },
} satisfies Prisma.VariantUnitInclude;

export async function lockCustomer(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  customerId: bigint,
) {
  const [customer] = await tx.$queryRaw<
    { id: bigint; status: string; full_name: string; phone: string | null }[]
  >`
    SELECT id, status::text, full_name, phone FROM customers
    WHERE id = ${customerId} AND store_id = ${storeId} FOR UPDATE
  `;
  if (!customer)
    throw new NotFoundException('Customer not found in this store');
  if (customer.status !== 'active')
    throw new ConflictException('Customer is inactive');
  return customer;
}

export async function getCartLines(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  customerId: bigint,
) {
  const cart = await tx.cart.findFirst({
    where: { storeId, customerId },
    include: { cartItems: { orderBy: { variantUnitId: 'asc' } } },
  });
  return { cartId: cart?.id, lines: cart?.cartItems ?? [] };
}

export async function loadSellingUnits(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  lines: OrderLineInput[],
  online: boolean,
  requireSellable = true,
) {
  const units = await tx.variantUnit.findMany({
    where: {
      storeId,
      id: { in: lines.map(({ variantUnitId }) => variantUnitId) },
    },
    include: sellingUnitInclude,
  });
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  return lines.map(({ variantUnitId, quantity }) => {
    const unit = byId.get(variantUnitId);
    if (!unit)
      throw new NotFoundException('Selling unit not found in this store');
    const variant = unit.productVariants;
    const product = variant.products;
    const sellable =
      variant.status === 'active' &&
      variant.variantUnits.length > 0 &&
      product.status === 'active' &&
      (!online || product.isPublished);
    if (requireSellable && !sellable)
      throw new ConflictException('A product is unavailable in this channel');
    return {
      unit,
      variant,
      product,
      quantity,
      baseQuantity: quantity * unit.conversionRate,
      sellable,
    };
  });
}

export async function readCart(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  lines: OrderLineInput[],
) {
  const items = await loadSellingUnits(tx, storeId, lines, true, false);
  const quantities = groupBaseQuantities(
    items.map(({ variant, baseQuantity }) => ({
      variantId: variant.id,
      baseQuantity,
    })),
  );
  const levels = await tx.inventoryLevel.findMany({
    where: { storeId, variantId: { in: [...quantities.keys()] } },
    select: { variantId: true, quantity: true },
  });
  const stock = new Map(
    levels.map(({ variantId, quantity }) => [variantId, quantity]),
  );
  return items.map(
    ({ unit, variant, product, quantity, baseQuantity, sellable }) => ({
      variantUnitId: unit.id.toString(),
      variantId: variant.id.toString(),
      productName: product.name,
      variantName: variant.name,
      unitName: unit.units.name,
      unitPrice: unit.price.toString(),
      quantity,
      baseQuantity,
      available:
        sellable && (stock.get(variant.id) ?? 0) >= quantities.get(variant.id)!,
    }),
  );
}
