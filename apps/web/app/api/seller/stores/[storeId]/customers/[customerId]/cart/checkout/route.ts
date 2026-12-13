import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const POST = sellerStoreRoute(
  ({ storeId, customerId }: { storeId: string; customerId: string }) =>
    `/stores/${storeId}/customers/${customerId}/cart/checkout`,
);
