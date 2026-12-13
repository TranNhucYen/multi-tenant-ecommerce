'use client';

import { useQueryClient } from '@tanstack/react-query';

export function useWarehouseRefresh(storeId: string, ...documents: string[]) {
  const client = useQueryClient();
  const paths = ['/products', '/inventory', ...documents];

  return () =>
    client.invalidateQueries({
      predicate: ({ queryKey }) => {
        const [scope, id, endpoint] = queryKey;
        return (
          scope === 'seller' &&
          id === storeId &&
          typeof endpoint === 'string' &&
          paths.some(
            (path) => endpoint === path || endpoint.startsWith(path + '/'),
          )
        );
      },
    });
}
