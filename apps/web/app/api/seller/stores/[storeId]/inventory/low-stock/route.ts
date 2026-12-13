import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({ storeId }) => `/stores/${storeId}/inventory/low-stock`,
  ['beforeVariantId'],
);
