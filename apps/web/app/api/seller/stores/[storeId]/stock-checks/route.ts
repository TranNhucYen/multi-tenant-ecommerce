import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId }) => `/stores/${storeId}/stock-checks`,
  ['beforeId', 'status'],
);

export { handler as GET, handler as POST };
