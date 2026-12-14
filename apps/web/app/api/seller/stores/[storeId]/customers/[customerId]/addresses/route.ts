import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({ storeId, customerId }: { storeId: string; customerId: string }) =>
    `/stores/${storeId}/customers/${customerId}/addresses`,
);
