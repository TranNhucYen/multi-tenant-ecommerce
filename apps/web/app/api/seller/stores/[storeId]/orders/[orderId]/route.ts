import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({ storeId, orderId }: { storeId: string; orderId: string }) =>
    `/stores/${storeId}/orders/${orderId}`,
);
