'use client';

import {
  Badge,
  Button,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
  Table,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { SubmitEvent } from 'react';
import { sellerApi, storePath } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import type { PaymentMethod } from '@/features/seller/api/types';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import {
  storeQueryKey,
  useStoreData,
} from '@/features/seller/hooks/use-store-data';

export function PaymentsScreen({ storeId }: { storeId: string }) {
  const methods = useStoreData<PaymentMethod[]>(
    storeId,
    '/payment-methods/manage',
  );
  const client = useQueryClient();
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({
        queryKey: storeQueryKey(storeId, '/payment-methods/manage'),
      }),
      client.invalidateQueries({
        queryKey: storeQueryKey(storeId, '/orders/pos/payment-methods'),
      }),
    ]);
  const create = useMutation({
    mutationFn: (data: { name: string; type: string }) =>
      sellerApi(storePath(storeId, '/payment-methods'), 'POST', data),
    onSuccess: refresh,
  });
  const toggle = useMutation({
    mutationFn: ({ id, isActive }: PaymentMethod) =>
      sellerApi(storePath(storeId, `/payment-methods/${id}`), 'PATCH', {
        isActive: !isActive,
      }),
    onSuccess: refresh,
  });

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get('name')).trim();
    if (name)
      create.mutate(
        { name, type: String(data.get('type')) },
        { onSuccess: () => form.reset() },
      );
  }

  return (
    <Stack gap="md">
      <SellerPageHeader title={labels.paymentMethods} />
      {methods.isPending && <Pending />}
      <ErrorNotice error={methods.error ?? create.error ?? toggle.error} />
      {methods.isSuccess && (
        <div className="grid gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_300px] min-[1200px]:items-start">
          <Paper
            withBorder
            p="md"
          >
            <form onSubmit={submit}>
              <Stack
                gap="sm"
                align="start"
              >
                <TextInput
                  label={labels.paymentName}
                  name="name"
                  maxLength={100}
                  w="100%"
                  required
                />
                <Select
                  label={labels.paymentType}
                  name="type"
                  defaultValue="cash"
                  w="100%"
                  allowDeselect={false}
                  data={Object.entries(labels.paymentTypes).map(
                    ([value, label]) => ({ value, label }),
                  )}
                />
                <Button
                  type="submit"
                  loading={create.isPending}
                >
                  {labels.add}
                </Button>
              </Stack>
            </form>
          </Paper>
          <Paper
            withBorder
            className="min-w-0 min-[1200px]:order-first"
          >
            {methods.data.length === 0 ? (
              <div className="px-4">
                <Empty />
              </div>
            ) : (
              <SellerTable minWidth={530}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{labels.paymentName}</Table.Th>
                    <Table.Th>{labels.paymentType}</Table.Th>
                    <Table.Th>{labels.orderStatus}</Table.Th>
                    <Table.Th ta="right">{labels.actions}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {methods.data.map((method) => (
                    <Table.Tr key={method.id}>
                      <Table.Td>
                        <Text
                          size="sm"
                          fw={600}
                          className="[overflow-wrap:anywhere]"
                        >
                          {method.name}
                        </Text>
                      </Table.Td>
                      <Table.Td>{labels.paymentTypes[method.type]}</Table.Td>
                      <Table.Td>
                        <Badge
                          color={method.isActive ? 'teal' : 'gray'}
                          variant="light"
                        >
                          {method.isActive ? labels.active : labels.inactive}
                        </Badge>
                      </Table.Td>
                      <Table.Td ta="right">
                        <Button
                          size="compact-sm"
                          variant="subtle"
                          disabled={toggle.isPending}
                          onClick={() => toggle.mutate(method)}
                        >
                          {method.isActive ? labels.disable : labels.enable}
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </SellerTable>
            )}
          </Paper>
        </div>
      )}
    </Stack>
  );
}
