import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId }) => `/stores/${storeId}/settings`,
);

export { handler as GET, handler as PATCH };
