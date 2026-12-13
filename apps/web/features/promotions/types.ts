export interface Promotion {
  id: string;
  name: string;
  description: string | null;
  scope: 'order' | 'product';
  status: 'draft' | 'active' | 'inactive';
  discountType: 'percentage' | 'fixed_amount';
  discountValue: string;
  maxDiscountAmount: string | null;
  minOrderAmount: string;
  startsAt: string;
  endsAt: string;
  isPublic: boolean;
}

export interface PromotionCode {
  id: string;
  code: string;
  usageLimit: number | null;
  usageLimitPerCustomer: number | null;
  usedCount: number;
  isActive: boolean;
}

export interface PromotionDetail extends Promotion {
  productIds: string[];
  codes: PromotionCode[];
}
