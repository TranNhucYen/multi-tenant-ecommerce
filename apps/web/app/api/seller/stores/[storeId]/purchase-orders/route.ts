import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId }) => `/stores/${storeId}/purchase-orders`,
);

export { handler as GET, handler as POST };
