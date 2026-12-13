import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

const handler = sellerStoreRoute(
  ({ storeId, invoiceId }: { storeId: string; invoiceId: string }) =>
    `/stores/${storeId}/purchase-invoices/${invoiceId}/payments`,
);

export { handler as GET, handler as POST };
