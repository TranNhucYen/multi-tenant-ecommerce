import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId }: { storeId: string }) => `/stores/${storeId}/shipping-carriers`,
);

export { handler as GET, handler as POST };
