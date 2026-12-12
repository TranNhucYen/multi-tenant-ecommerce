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
  attributes: ProductVariantAttribute[];
  units: ProductUnitResponse[];
}

export interface ProductVariantAttribute {
  attributeId: string;
  valueId: string;
  name: string;
  value: string;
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
