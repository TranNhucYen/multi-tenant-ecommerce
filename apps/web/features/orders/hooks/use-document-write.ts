'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import {
  SellerApiError,
  sellerApi,
  storePath,
} from '@/features/seller/api/client';
import { isUncertainWrite } from '../api';

export function useDocumentWrite(
  storeId: string,
  endpoint: string,
  method: 'POST' | 'PATCH',
  refresh: () => Promise<unknown>,
  complete?: () => void,
) {
  const inFlight = useRef(false);
  const mutation = useMutation({
    mutationFn: (data: object) =>
      sellerApi(storePath(storeId, endpoint), method, data),
    onSuccess: async () => {
      await refresh();
      complete?.();
    },
    onError: async (error) => {
      if (
        isUncertainWrite(error) ||
        (error instanceof SellerApiError && error.status === 409)
      ) {
        await refresh();
      }
    },
    onSettled: () => {
      inFlight.current = false;
    },
  });

  return {
    pending: mutation.isPending,
    error: mutation.error,
    uncertain: mutation.isError && isUncertainWrite(mutation.error),
    submit(data: object) {
      if (inFlight.current) return;
      inFlight.current = true;
      mutation.mutate(data);
    },
  };
}
