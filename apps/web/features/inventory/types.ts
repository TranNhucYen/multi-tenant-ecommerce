import type { Product } from '@/features/seller/api/types';
import type { inventoryLabels } from './labels';

export type Variant = Product['variants'][number] & { productName: string };
export function catalogVariants(products: Product[]): Variant[] {
  return products.flatMap(({ name, variants }) =>
    variants.map((variant) => ({ ...variant, productName: name })),
  );
}

export function variantLabel(variant: Variant) {
  return `${variant.productName} · ${variant.name} · ${variant.sku}`;
}

export interface InventoryLevel {
  quantity: number;
  updatedAt: string;
}

export interface StockMovement {
  id: string;
  type: keyof typeof inventoryLabels.movements;
  note: string | null;
  referenceType: string | null;
  referenceId: string | null;
  quantityChange: number;
  quantityAfter: number;
  createdAt: string;
}

export interface LowStockPage {
  lowStockThreshold: number;
  items: {
    variantId: string;
    variantName: string;
    sku: string;
    productName: string;
    quantity: number;
  }[];
  nextBeforeVariantId: string | null;
}

export interface CursorPage<Item> {
  items: Item[];
  nextBeforeId: string | null;
}

export interface StockCheck {
  id: string;
  code: string;
  status: keyof typeof inventoryLabels.statuses;
  note: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface CountedItem {
  id: string;
  variantId: string;
  systemQuantity: number;
  countedQuantity: number | null;
  startedAt: string;
  countedAt: string | null;
  difference: number | null;
  note: string | null;
}

export interface StockCheckDetail extends StockCheck {
  items: CountedItem[];
}
