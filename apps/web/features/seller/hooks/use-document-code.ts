'use client';

import { useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { sellerApi, storePath } from '../api/client';

export function useDocumentCode(storeId: string, endpoint: string) {
  const formId = useId();
  const path = storePath(storeId, endpoint + '/reserve-code');
  return useQuery({
    queryKey: ['document-code', path, formId],
    queryFn: () =>
      sellerApi<{ code: string; reservation: string }>(path, 'POST'),
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}
