'use client';

import {
  Badge,
  Button,
  Group,
  Paper,
  Stack,
  Text,
  TextInput,
  Table,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type SubmitEvent } from 'react';
import { sellerApi, storePath } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import type { Category } from '@/features/seller/api/types';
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

export function CategoriesScreen({ storeId }: { storeId: string }) {
  const path = '/categories';
  const categories = useStoreData<Category[]>(storeId, path);
  const client = useQueryClient();
  const [editing, setEditing] = useState<string>();
  const [name, setName] = useState('');
  const nameInput = useRef<HTMLInputElement>(null);
  const change = useMutation({
    mutationFn: ({
      id,
      method,
      name,
    }: {
      id?: string;
      method: string;
      name?: string;
    }) =>
      sellerApi(
        storePath(storeId, id ? `${path}/${id}` : path),
        method,
        name ? { name } : undefined,
      ),
    onSuccess: async () => {
      setEditing(undefined);
      setName('');
      await Promise.all([
        client.invalidateQueries({ queryKey: storeQueryKey(storeId, path) }),
        client.invalidateQueries({
          queryKey: storeQueryKey(storeId, '/products'),
        }),
      ]);
    },
  });

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim())
      change.mutate({
        id: editing,
        method: editing ? 'PATCH' : 'POST',
        name: name.trim(),
      });
  }

  return (
    <Stack gap="md">
      <SellerPageHeader title={labels.categories} />
      <ErrorNotice error={change.error ?? categories.error} />
      <div className="grid gap-4 min-[1200px]:grid-cols-[minmax(0,1fr)_300px] min-[1200px]:items-start">
        <Paper
          withBorder
          p="md"
        >
          <form onSubmit={submit}>
            <Stack gap="sm">
              <TextInput
                ref={nameInput}
                label={labels.categoryName}
                value={name}
                maxLength={150}
                onChange={(event) => setName(event.currentTarget.value)}
                required
              />
              <Group gap="xs">
                <Button
                  type="submit"
                  loading={change.isPending}
                >
                  {editing ? labels.save : labels.add}
                </Button>
                {editing && (
                  <Button
                    variant="subtle"
                    onClick={() => {
                      setEditing(undefined);
                      setName('');
                    }}
                  >
                    {labels.cancel}
                  </Button>
                )}
              </Group>
            </Stack>
          </form>
        </Paper>
        <Paper
          withBorder
          className="min-w-0 min-[1200px]:order-first"
        >
          {categories.isPending && <Pending />}
          {categories.data?.length === 0 && (
            <div className="px-4">
              <Empty />
            </div>
          )}
          {Boolean(categories.data?.length) && (
            <SellerTable minWidth={400}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{labels.categoryName}</Table.Th>
                  <Table.Th ta="right">{labels.actions}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {categories.data?.map((category) => (
                  <Table.Tr key={category.id}>
                    <Table.Td>
                      <Group gap="xs">
                        <Text
                          size="sm"
                          fw={600}
                          className="[overflow-wrap:anywhere]"
                        >
                          {category.name}
                        </Text>
                        {category.isDefault && (
                          <Badge variant="light">
                            {labels.defaultCategory}
                          </Badge>
                        )}
                      </Group>
                    </Table.Td>
                    <Table.Td>
                      <Group
                        gap={4}
                        justify="end"
                        wrap="nowrap"
                      >
                        <Button
                          variant="subtle"
                          size="compact-sm"
                          disabled={change.isPending}
                          onClick={() => {
                            change.reset();
                            setEditing(category.id);
                            setName(category.name);
                            nameInput.current?.focus();
                          }}
                        >
                          {labels.edit}
                        </Button>
                        {!category.isDefault && (
                          <Button
                            variant="subtle"
                            color="red"
                            size="compact-sm"
                            disabled={change.isPending}
                            onClick={() => {
                              if (window.confirm(labels.confirmDelete))
                                change.mutate({
                                  id: category.id,
                                  method: 'DELETE',
                                });
                            }}
                          >
                            {labels.remove}
                          </Button>
                        )}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </SellerTable>
          )}
        </Paper>
      </div>
    </Stack>
  );
}
