import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId, categoryId }: { storeId: string; categoryId: string }) =>
    `/stores/${storeId}/categories/${categoryId}`,
);

export { handler as PATCH, handler as DELETE };
