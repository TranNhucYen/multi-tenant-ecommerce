'use client';

import { useQueryClient } from '@tanstack/react-query';

export function useCashLedgerRefresh(storeId: string) {
  const client = useQueryClient();
  return () =>
    client.invalidateQueries({
      predicate: ({ queryKey: [scope, id, path] }) =>
        scope === 'seller' &&
        id === storeId &&
        typeof path === 'string' &&
        (path === '/cash-ledger' || path.startsWith('/cash-ledger/')),
    });
}
