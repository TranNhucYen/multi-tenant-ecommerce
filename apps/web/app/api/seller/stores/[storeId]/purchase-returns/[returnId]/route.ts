import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({ storeId, returnId }: { storeId: string; returnId: string }) =>
    `/stores/${storeId}/purchase-returns/${returnId}`,
);
