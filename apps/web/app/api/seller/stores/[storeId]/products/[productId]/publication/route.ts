import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const PATCH = sellerStoreRoute(
  ({ storeId, productId }: { storeId: string; productId: string }) =>
    `/stores/${storeId}/products/${productId}/publication`,
);
