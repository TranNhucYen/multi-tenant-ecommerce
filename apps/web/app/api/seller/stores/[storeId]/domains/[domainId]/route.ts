import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId, domainId }: { storeId: string; domainId: string }) =>
    `/stores/${storeId}/domains/${domainId}`,
);

export { handler as PATCH, handler as DELETE };
