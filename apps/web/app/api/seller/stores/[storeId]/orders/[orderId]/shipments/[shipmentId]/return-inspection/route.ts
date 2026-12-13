import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const POST = sellerStoreRoute(
  ({
    storeId,
    orderId,
    shipmentId,
  }: {
    storeId: string;
    orderId: string;
    shipmentId: string;
  }) =>
    `/stores/${storeId}/orders/${orderId}/shipments/${shipmentId}/return-inspection`,
);
