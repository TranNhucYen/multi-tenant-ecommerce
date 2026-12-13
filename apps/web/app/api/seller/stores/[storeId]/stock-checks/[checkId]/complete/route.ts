import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const POST = sellerStoreRoute(
  ({ storeId, checkId }: { storeId: string; checkId: string }) =>
    `/stores/${storeId}/stock-checks/${checkId}/complete`,
);
