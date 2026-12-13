'use client';

import { Badge, Button, Group, Paper, Stack, Table, Text } from '@mantine/core';
import Link from 'next/link';
import { money, storePage } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { promotionLabels as copy } from '../labels';
import type { Promotion } from '../types';

export function promotionStatus(promotion: Promotion, readAt: number) {
  if (new Date(promotion.endsAt).getTime() <= readAt) return copy.expired;
  if (promotion.status === 'draft') return copy.draft;
  return promotion.status === 'active' ? labels.active : labels.inactive;
}

export function promotionValue(promotion: Promotion) {
  return promotion.discountType === 'percentage'
    ? `${money(promotion.discountValue)}%`
    : money(promotion.discountValue);
}

export function PromotionsScreen({ storeId }: { storeId: string }) {
  const query = useStoreData<Promotion[]>(storeId, '/promotions');
  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.title}>
        <Button
          component={Link}
          href={storePage(storeId, 'promotions/new')}
        >
          {copy.create}
        </Button>
      </SellerPageHeader>
      <ErrorNotice error={query.error} />
      {query.isPending && <Pending />}
      {query.data?.length === 0 && <Empty />}
      {query.data && query.data.length > 0 && (
        <Paper withBorder>
          <SellerTable
            minWidth={680}
            scroll={{ label: copy.title, maxHeight: 'min(40rem, 66dvh)' }}
          >
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{copy.name}</Table.Th>
                <Table.Th>{copy.scope}</Table.Th>
                <Table.Th>{copy.value}</Table.Th>
                <Table.Th>{copy.end}</Table.Th>
                <Table.Th>{labels.orderStatus}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {query.data.map((promotion) => (
                <Table.Tr key={promotion.id}>
                  <Table.Td>
                    <Text
                      component={Link}
                      href={storePage(storeId, `promotions/${promotion.id}`)}
                      fw={650}
                      c="teal.8"
                    >
                      {promotion.name}
                    </Text>
                  </Table.Td>
                  <Table.Td>{copy.scopes[promotion.scope]}</Table.Td>
                  <Table.Td>{promotionValue(promotion)}</Table.Td>
                  <Table.Td>
                    {new Date(promotion.endsAt).toLocaleString('vi-VN')}
                  </Table.Td>
                  <Table.Td>
                    <Group gap={0}>
                      <Badge variant="light">
                        {promotionStatus(promotion, query.dataUpdatedAt)}
                      </Badge>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </SellerTable>
        </Paper>
      )}
    </Stack>
  );
}
