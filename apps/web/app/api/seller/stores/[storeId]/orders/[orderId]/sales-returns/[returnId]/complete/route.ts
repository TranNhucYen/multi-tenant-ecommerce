import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const POST = sellerStoreRoute(
  ({
    storeId,
    orderId,
    returnId,
  }: {
    storeId: string;
    orderId: string;
    returnId: string;
  }) =>
    `/stores/${storeId}/orders/${orderId}/sales-returns/${returnId}/complete`,
);
