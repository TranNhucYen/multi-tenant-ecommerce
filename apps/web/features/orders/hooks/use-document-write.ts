'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import {
  SellerApiError,
  sellerApi,
  storePath,
} from '@/features/seller/api/client';
import { isUncertainWrite } from '../api';

export function useDocumentWrite<Result = unknown>(
  storeId: string,
  endpoint: string,
  method: 'POST' | 'PATCH' | 'PUT',
  refresh: () => Promise<unknown>,
  complete?: (result: Result) => void,
) {
  const inFlight = useRef(false);
  const mutation = useMutation({
    mutationFn: (data: object) =>
      sellerApi<Result>(storePath(storeId, endpoint), method, data),
    onSuccess: async (result) => {
      await refresh();
      complete?.(result);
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
