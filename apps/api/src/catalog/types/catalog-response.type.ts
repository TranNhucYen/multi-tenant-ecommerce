export interface CategoryResponse {
  id: string;
  storeId: string;
  name: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductCategorySummary {
  id: string;
  name: string;
}

export interface ProductUnitResponse {
  id: string;
  unitId: string;
  name: string;
  conversionRate: number;
  isBase: boolean;
  price: string;
  barcode: string | null;
}

export interface ProductVariantResponse {
  id: string;
  name: string;
  sku: string;
  costPrice: string;
  status: 'active' | 'hidden';
  inventory: number;
  units: ProductUnitResponse[];
}

export interface ProductResponse {
  id: string;
  storeId: string;
  name: string;
  description: string | null;
  status: 'active' | 'hidden';
  isPublished: boolean;
  category: ProductCategorySummary;
  variants: ProductVariantResponse[];
}
