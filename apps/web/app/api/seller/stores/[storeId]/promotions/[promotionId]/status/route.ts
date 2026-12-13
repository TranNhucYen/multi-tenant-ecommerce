import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const PATCH = sellerStoreRoute(
  ({ storeId, promotionId }: { storeId: string; promotionId: string }) =>
    `/stores/${storeId}/promotions/${promotionId}/status`,
);
