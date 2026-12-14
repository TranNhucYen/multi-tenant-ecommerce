import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId }) =>
    `/stores/${storeId}/permissions`,
);

export { handler as GET };
