'use client';

import {
  Badge,
  Button,
  Group,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import type { SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import {
  money,
  sellerApi,
  storePage,
  storePath,
} from '@/features/seller/api/client';
import type { Product } from '@/features/seller/api/types';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerScrollArea } from '@/features/seller/components/seller-scroll-area';
import { SellerTable } from '@/features/seller/components/seller-table';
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
import { promotionLabels as copy } from '../labels';
import type { PromotionDetail } from '../types';
import { promotionStatus, promotionValue } from './promotions-screen';

export function PromotionDetails({
  storeId,
  promotionId,
}: {
  storeId: string;
  promotionId: string;
}) {
  const path = `/promotions/${promotionId}`;
  const query = useStoreData<PromotionDetail>(storeId, path);
  const products = useStoreData<Product[]>(storeId, '/products');
  const promotion = query.data;
  const client = useQueryClient();
  const refresh = () =>
    Promise.all(
      ['/promotions', path].map((endpoint) =>
        client.invalidateQueries({
          queryKey: storeQueryKey(storeId, endpoint),
        }),
      ),
    );
  const status = useMutation({
    mutationFn: (active: boolean) =>
      sellerApi(storePath(storeId, `${path}/status`), 'PATCH', {
        status: active ? 'active' : 'inactive',
      }),
    onSettled: refresh,
  });
  const createCode = useMutation({
    mutationFn: (data: {
      code: string;
      usageLimit?: number;
      usageLimitPerCustomer?: number;
    }) => sellerApi(storePath(storeId, `${path}/codes`), 'POST', data),
    onSettled: refresh,
  });
  const toggleCode = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      sellerApi(storePath(storeId, `${path}/codes/${id}/status`), 'PATCH', {
        isActive,
      }),
    onSettled: refresh,
  });

  function submitCode(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const code = readField(data, 'code');
    if (code)
      createCode.mutate(
        {
          code,
          usageLimit: readField(data, 'usageLimit')
            ? Number(readField(data, 'usageLimit'))
            : undefined,
          usageLimitPerCustomer: readField(data, 'usageLimitPerCustomer')
            ? Number(readField(data, 'usageLimitPerCustomer'))
            : undefined,
        },
        { onSuccess: () => form.reset() },
      );
  }

  return (
    <Stack gap="md">
      <SellerPageHeader title={promotion?.name ?? copy.title}>
        <Button
          component={Link}
          href={storePage(storeId, 'promotions')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      {query.isPending && <Pending />}
      <ErrorNotice error={query.error} />
      {promotion && (
        <>
          <Paper
            withBorder
            p="md"
          >
            <Stack gap="sm">
              <Group justify="space-between">
                <Badge variant="light">
                  {promotionStatus(promotion, query.dataUpdatedAt)}
                </Badge>
                <Button
                  variant="light"
                  loading={status.isPending}
                  disabled={
                    promotion.status !== 'active' &&
                    new Date(promotion.endsAt).getTime() <= query.dataUpdatedAt
                  }
                  onClick={() => status.mutate(promotion.status !== 'active')}
                >
                  {promotion.status === 'active'
                    ? labels.disable
                    : labels.enable}
                </Button>
              </Group>
              <Text fw={650}>
                {copy.scopes[promotion.scope]} · {promotionValue(promotion)}
              </Text>
              <Group gap="sm">
                <Text size="sm">
                  {copy.start}{' '}
                  {new Date(promotion.startsAt).toLocaleString('vi-VN')}
                </Text>
                <Text size="sm">
                  {copy.end}{' '}
                  {new Date(promotion.endsAt).toLocaleString('vi-VN')}
                </Text>
              </Group>
              <Text size="sm">
                {copy.minimum} {money(promotion.minOrderAmount)}
              </Text>
              {promotion.maxDiscountAmount && (
                <Text size="sm">
                  {copy.maximum} {money(promotion.maxDiscountAmount)}
                </Text>
              )}
              {promotion.description && (
                <Text size="sm">{promotion.description}</Text>
              )}
              {promotion.isPublic && <Text size="sm">{copy.public}</Text>}
              {promotion.productIds.length > 0 && (
                <Stack gap={2}>
                  <Text
                    size="sm"
                    fw={600}
                  >
                    {copy.targets}
                  </Text>
                  <SellerScrollArea
                    label={copy.targets}
                    maxHeight="min(15rem, 35dvh)"
                  >
                    {promotion.productIds.map((id) => (
                      <Text
                        key={id}
                        size="sm"
                      >
                        {products.data?.find((product) => product.id === id)
                          ?.name ?? `#${id}`}
                      </Text>
                    ))}
                  </SellerScrollArea>
                </Stack>
              )}
              <ErrorNotice error={status.error} />
            </Stack>
          </Paper>
          <Paper withBorder>
            <Stack
              gap="sm"
              p="md"
            >
              <Title
                order={2}
                fz="lg"
              >
                {copy.codesTitle}
              </Title>
              <form onSubmit={submitCode}>
                <Group align="end">
                  <TextInput
                    name="code"
                    label={copy.code}
                    maxLength={100}
                    required
                  />
                  <TextInput
                    name="usageLimit"
                    label={copy.usageLimit}
                    type="number"
                    min={1}
                    max={2_147_483_647}
                    step={1}
                  />
                  <TextInput
                    name="usageLimitPerCustomer"
                    label={copy.perCustomer}
                    type="number"
                    min={1}
                    max={2_147_483_647}
                    step={1}
                  />
                  <Button
                    type="submit"
                    loading={createCode.isPending}
                  >
                    {copy.addCode}
                  </Button>
                </Group>
              </form>
              <ErrorNotice error={createCode.error ?? toggleCode.error} />
              {promotion.codes.length === 0 && <Empty />}
            </Stack>
            {promotion.codes.length > 0 && (
              <SellerTable
                minWidth={620}
                scroll={{
                  label: copy.codesTitle,
                  maxHeight: 'min(26rem, 48dvh)',
                }}
              >
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{copy.code}</Table.Th>
                    <Table.Th>{copy.usedCount}</Table.Th>
                    <Table.Th>{copy.usageLimit}</Table.Th>
                    <Table.Th>{copy.perCustomer}</Table.Th>
                    <Table.Th>{labels.orderStatus}</Table.Th>
                    <Table.Th>{labels.actions}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {promotion.codes.map((code) => (
                    <Table.Tr key={code.id}>
                      <Table.Td>
                        <Text fw={650}>{code.code}</Text>
                      </Table.Td>
                      <Table.Td>{code.usedCount}</Table.Td>
                      <Table.Td>{code.usageLimit ?? copy.unlimited}</Table.Td>
                      <Table.Td>
                        {code.usageLimitPerCustomer ?? copy.unlimited}
                      </Table.Td>
                      <Table.Td>
                        <Badge
                          variant="light"
                          color={code.isActive ? 'teal' : 'gray'}
                        >
                          {code.isActive ? labels.active : labels.inactive}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        <Button
                          size="compact-sm"
                          variant="subtle"
                          disabled={toggleCode.isPending}
                          onClick={() =>
                            toggleCode.mutate({
                              id: code.id,
                              isActive: !code.isActive,
                            })
                          }
                        >
                          {code.isActive ? labels.disable : labels.enable}
                        </Button>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </SellerTable>
            )}
          </Paper>
        </>
      )}
    </Stack>
  );
}
