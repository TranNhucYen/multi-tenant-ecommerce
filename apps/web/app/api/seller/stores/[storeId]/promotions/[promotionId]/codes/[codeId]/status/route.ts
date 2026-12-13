import { sellerStoreRoute } from '@/features/seller/api/route-handlers';

type CodeRouteParams = {
  storeId: string;
  promotionId: string;
  codeId: string;
};

export const PATCH = sellerStoreRoute<CodeRouteParams>(
  ({ storeId, promotionId, codeId }) =>
    `/stores/${storeId}/promotions/${promotionId}/codes/${codeId}/status`,
);
