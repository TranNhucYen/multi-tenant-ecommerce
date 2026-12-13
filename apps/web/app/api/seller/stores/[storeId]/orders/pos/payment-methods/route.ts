import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({ storeId }) => `/stores/${storeId}/orders/pos/payment-methods`,
);
