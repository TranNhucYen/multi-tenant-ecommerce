import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const PATCH = sellerStoreRoute(
  ({ storeId, supplierId }: { storeId: string; supplierId: string }) =>
    `/stores/${storeId}/suppliers/${supplierId}`,
);
