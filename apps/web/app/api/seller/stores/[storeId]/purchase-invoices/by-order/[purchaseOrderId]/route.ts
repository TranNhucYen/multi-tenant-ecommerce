import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({
    storeId,
    purchaseOrderId,
  }: {
    storeId: string;
    purchaseOrderId: string;
  }) => `/stores/${storeId}/purchase-invoices/by-order/${purchaseOrderId}`,
);
