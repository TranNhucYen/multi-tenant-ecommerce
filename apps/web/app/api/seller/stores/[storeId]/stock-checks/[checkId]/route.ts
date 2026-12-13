import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({ storeId, checkId }: { storeId: string; checkId: string }) =>
    `/stores/${storeId}/stock-checks/${checkId}`,
);
