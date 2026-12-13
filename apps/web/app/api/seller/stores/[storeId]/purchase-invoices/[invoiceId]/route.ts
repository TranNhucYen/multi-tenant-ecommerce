import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const GET = sellerStoreRoute(
  ({ storeId, invoiceId }: { storeId: string; invoiceId: string }) =>
    `/stores/${storeId}/purchase-invoices/${invoiceId}`,
);
