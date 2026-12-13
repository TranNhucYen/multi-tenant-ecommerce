import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const POST = sellerStoreRoute(
  ({ storeId, orderId }: { storeId: string; orderId: string }) =>
    `/stores/${storeId}/orders/${orderId}/cancellation-refunds`,
);
