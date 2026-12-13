import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId, orderId }: { storeId: string; orderId: string }) =>
    `/stores/${storeId}/orders/${orderId}/sales-returns`,
);

export { handler as GET, handler as POST };
