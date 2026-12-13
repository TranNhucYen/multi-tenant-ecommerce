import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const PATCH = sellerStoreRoute(
  ({ storeId, methodId }: { storeId: string; methodId: string }) =>
    `/stores/${storeId}/payment-methods/${methodId}`,
);
