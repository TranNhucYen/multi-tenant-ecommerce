import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const POST = sellerStoreRoute(
  ({
    storeId,
    purchaseOrderId,
  }: {
    storeId: string;
    purchaseOrderId: string;
  }) => `/stores/${storeId}/purchase-orders/${purchaseOrderId}/receive`,
);
