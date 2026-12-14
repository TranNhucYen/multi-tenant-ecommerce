import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const PATCH = sellerStoreRoute(
  ({ storeId, categoryId }: { storeId: string; categoryId: string }) =>
    `/stores/${storeId}/cash-ledger/categories/${categoryId}`,
);
