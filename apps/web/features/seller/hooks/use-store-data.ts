'use client';

import { useQuery } from '@tanstack/react-query';
import { sellerApi, storePath } from '../api/client';

export function useStoreData<T>(storeId: string, path: string, search = '') {
  return useQuery({
    queryKey: ['seller', storeId, path, search],
    queryFn: () => sellerApi<T>(storePath(storeId, path) + search),
  });
}

export function storeQueryKey(storeId: string, path: string) {
  return ['seller', storeId, path];
}
