import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({ storeId, variantId }: { storeId: string; variantId: string }) =>
    `/stores/${storeId}/inventory/${variantId}/movements`,
  ['beforeId'],
);
