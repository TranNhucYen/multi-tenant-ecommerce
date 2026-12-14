import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId, roleId }: { storeId: string; roleId: string }) =>
    `/stores/${storeId}/roles/${roleId}/permissions`,
);

export { handler as PUT };
