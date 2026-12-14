import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId }) => `/stores/${storeId}/cash-ledger/categories`,
);

export { handler as GET, handler as POST };
