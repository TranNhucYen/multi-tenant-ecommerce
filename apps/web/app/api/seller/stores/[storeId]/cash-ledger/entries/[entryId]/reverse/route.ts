import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const POST = sellerStoreRoute(
  ({ storeId, entryId }: { storeId: string; entryId: string }) =>
    `/stores/${storeId}/cash-ledger/entries/${entryId}/reverse`,
);
