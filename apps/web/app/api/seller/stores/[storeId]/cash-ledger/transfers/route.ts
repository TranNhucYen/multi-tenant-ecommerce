import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const POST = sellerStoreRoute(
  ({ storeId }) => `/stores/${storeId}/cash-ledger/transfers`,
);
