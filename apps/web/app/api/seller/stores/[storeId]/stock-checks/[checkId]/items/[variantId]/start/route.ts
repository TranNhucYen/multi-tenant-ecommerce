import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const PUT = sellerStoreRoute(
  ({
    storeId,
    checkId,
    variantId,
  }: {
    storeId: string;
    checkId: string;
    variantId: string;
  }) => `/stores/${storeId}/stock-checks/${checkId}/items/${variantId}/start`,
);
