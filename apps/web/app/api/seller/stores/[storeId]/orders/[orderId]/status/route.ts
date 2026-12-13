import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const PATCH = sellerStoreRoute(
  ({ storeId, orderId }: { storeId: string; orderId: string }) =>
    `/stores/${storeId}/orders/${orderId}/status`,
);
