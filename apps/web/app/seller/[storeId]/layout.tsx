import { Alert, Container, Stack } from '@mantine/core';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { backendRequest, sellerToken } from '@/features/seller/api/server';
import type { Store } from '@/features/seller/api/types';
import { StoreShell } from '@/features/seller/components/store-shell';
import { sellerLabels as labels } from '@/features/seller/constants/labels';

export default async function StoreLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ storeId: string }>;
}) {
  const { storeId } = await params;
  if (!/^[1-9]\d*$/.test(storeId)) notFound();
  const token = await sellerToken();
  if (!token) redirect('/seller/login');

  const response = await backendRequest('/stores/mine', undefined, token).catch(
    () => null,
  );
  if (response?.status === 401) redirect('/seller/login');
  if (response?.status === 403) redirect('/seller');

  if (!response?.ok) {
    return (
      <Container py="xl">
        <Alert color="red">{labels.unavailable}</Alert>
      </Container>
    );
  }

  const stores = (await response.json()) as Store[];
  const store = stores.find(({ id }) => id === storeId);
  if (!store) notFound();

  return (
    <StoreShell
      storeId={storeId}
      storeName={store.name}
    >
      <Stack gap="lg">
        {store.status === 'suspended' && (
          <Alert color="yellow">{labels.suspended}</Alert>
        )}
        {children}
      </Stack>
    </StoreShell>
  );
}
