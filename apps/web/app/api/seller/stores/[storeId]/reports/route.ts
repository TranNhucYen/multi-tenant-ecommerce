import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({ storeId }) => `/stores/${storeId}/reports`,
  ['from', 'to'],
);
