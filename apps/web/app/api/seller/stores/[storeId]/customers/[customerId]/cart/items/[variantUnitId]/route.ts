import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

export const DELETE = sellerStoreRoute(
  ({
    storeId,
    customerId,
    variantUnitId,
  }: {
    storeId: string;
    customerId: string;
    variantUnitId: string;
  }) =>
    `/stores/${storeId}/customers/${customerId}/cart/items/${variantUnitId}`,
);
