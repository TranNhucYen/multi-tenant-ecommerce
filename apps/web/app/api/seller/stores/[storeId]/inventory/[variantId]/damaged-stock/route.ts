import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const POST = sellerStoreRoute(
  ({ storeId, variantId }: { storeId: string; variantId: string }) =>
    `/stores/${storeId}/inventory/${variantId}/damaged-stock`,
);
