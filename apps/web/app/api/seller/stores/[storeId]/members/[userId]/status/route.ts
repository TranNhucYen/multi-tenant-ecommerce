import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId, userId }: { storeId: string; userId: string }) =>
    `/stores/${storeId}/members/${userId}/status`,
);

export { handler as PATCH };
