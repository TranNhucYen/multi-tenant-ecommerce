import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const PATCH = sellerStoreRoute(
  ({ storeId, carrierId }: { storeId: string; carrierId: string }) =>
    `/stores/${storeId}/shipping-carriers/${carrierId}`,
);
