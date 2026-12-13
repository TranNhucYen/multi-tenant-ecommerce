'use client';

import { Badge, Button, Group, Paper, Stack, Table, Text } from '@mantine/core';
import Link from 'next/link';
import { useState } from 'react';
import { orderLabels as orderText } from '../labels';
import { money, storePage } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import type { OrderPage } from '@/features/seller/api/types';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';

export function OrdersScreen({ storeId }: { storeId: string }) {
  const [pages, setPages] = useState<string[]>([]);
  const current = pages.at(-1);
  const query = useStoreData<OrderPage>(
    storeId,
    '/orders',
    current ? `?beforeId=${current}` : '',
  );

  return (
    <Stack gap="md">
      <SellerPageHeader title={labels.orders}>
        <Group gap="xs">
          <Button
            component={Link}
            href={storePage(storeId, 'orders/cart')}
            variant="light"
          >
            {orderText.customerCart}
          </Button>
          <Button
            component={Link}
            href={storePage(storeId, 'orders/new')}
          >
            {orderText.newOrder}
          </Button>
        </Group>
      </SellerPageHeader>
      {query.isPending && <Pending />}
      <ErrorNotice error={query.error} />
      {query.data?.orders.length === 0 && <Empty />}
      {query.data && query.data.orders.length > 0 && (
        <Paper withBorder>
          <SellerTable
            minWidth={735}
            scroll={{ label: labels.orders, maxHeight: 'min(40rem, 66dvh)' }}
          >
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{labels.orderCode}</Table.Th>
                <Table.Th>{orderText.orderChannel}</Table.Th>
                <Table.Th>{labels.date}</Table.Th>
                <Table.Th>{labels.orderStatus}</Table.Th>
                <Table.Th>{orderText.paymentTitle}</Table.Th>
                <Table.Th ta="right">{labels.total}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {query.data.orders.map((order) => (
                <Table.Tr key={order.id}>
                  <Table.Td>
                    <Text
                      component={Link}
                      href={storePage(storeId, `orders/${order.id}`)}
                      c="teal.8"
                      fw={600}
                      td="underline"
                    >
                      {order.code}
                    </Text>
                  </Table.Td>
                  <Table.Td>{orderText.channels[order.channel]}</Table.Td>
                  <Table.Td>
                    {new Date(order.createdAt).toLocaleString('vi-VN')}
                  </Table.Td>
                  <Table.Td>
                    <Badge variant="light">
                      {labels.orderStatuses[order.status]}
                    </Badge>
                  </Table.Td>
                  <Table.Td>
                    {orderText.paymentStatuses[order.paymentStatus]}
                  </Table.Td>
                  <Table.Td
                    ta="right"
                    className="font-medium tabular-nums"
                  >
                    {money(order.totalAmount)}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </SellerTable>
        </Paper>
      )}
      <Group justify="end">
        <Button
          variant="light"
          disabled={!pages.length}
          onClick={() => setPages(pages.slice(0, -1))}
        >
          {labels.previous}
        </Button>
        <Button
          variant="light"
          disabled={!query.data?.nextBeforeId}
          onClick={() => {
            if (query.data?.nextBeforeId)
              setPages([...pages, query.data.nextBeforeId]);
          }}
        >
          {labels.next}
        </Button>
      </Group>
    </Stack>
  );
}
