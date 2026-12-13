'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef } from 'react';
import { sellerApi, storePath } from '@/features/seller/api/client';
import { isUncertainWrite } from '../api';

export function useOrderRequest<Input extends object, Result>(
  storeId: string,
  endpoint: string,
  onSuccess: (result: Result) => void | Promise<void>,
) {
  const inFlight = useRef(false);
  const mutation = useMutation({
    mutationFn: (data: Input & { requestId: string }) =>
      sellerApi<Result>(storePath(storeId, endpoint), 'POST', data),
    onSuccess,
    onSettled: () => {
      inFlight.current = false;
    },
  });
  const uncertain = mutation.isError && isUncertainWrite(mutation.error);
  function send(data: Input & { requestId: string }) {
    if (inFlight.current) return;
    inFlight.current = true;
    mutation.mutate(data);
  }
  return {
    pending: mutation.isPending,
    uncertain,
    error: mutation.error,
    submit: (input: Input) =>
      send({ ...input, requestId: crypto.randomUUID() }),
    retry: () => {
      if (uncertain && mutation.variables) send(mutation.variables);
    },
  };
}
