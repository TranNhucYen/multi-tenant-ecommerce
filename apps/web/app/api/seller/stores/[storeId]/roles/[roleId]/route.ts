import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId, roleId }: { storeId: string; roleId: string }) =>
    `/stores/${storeId}/roles/${roleId}`,
);

export { handler as PATCH, handler as DELETE };
