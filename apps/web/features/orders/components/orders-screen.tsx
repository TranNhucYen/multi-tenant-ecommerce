'use client';

import { Badge, Button, Group, Paper, Stack, Table, Text } from '@mantine/core';
import Link from 'next/link';
import { useState } from 'react';
import { money, storePage } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import type { OrderDetail, OrderPage } from '@/features/seller/api/types';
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
      <SellerPageHeader title={labels.orders} />
      {query.isPending && <Pending />}
      <ErrorNotice error={query.error} />
      {query.data?.orders.length === 0 && <Empty />}
      {query.data && query.data.orders.length > 0 && (
        <Paper withBorder>
          <SellerTable minWidth={610}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{labels.orderCode}</Table.Th>
                <Table.Th>{labels.date}</Table.Th>
                <Table.Th>{labels.orderStatus}</Table.Th>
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
                    >
                      {order.code}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    {new Date(order.createdAt).toLocaleString('vi-VN')}
                  </Table.Td>
                  <Table.Td>
                    <Badge variant="light">
                      {labels.orderStatuses[order.status]}
                    </Badge>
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

export function OrderDetails({
  storeId,
  orderId,
}: {
  storeId: string;
  orderId: string;
}) {
  const query = useStoreData<OrderDetail>(storeId, `/orders/${orderId}`);
  const order = query.data;

  return (
    <Stack
      gap="md"
      maw={1040}
    >
      <SellerPageHeader title={order?.code ?? labels.orders}>
        <Button
          component={Link}
          href={storePage(storeId, 'orders')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      {query.isPending && <Pending />}
      <ErrorNotice error={query.error} />
      {order && (
        <Paper withBorder>
          <Stack>
            <Group
              justify="space-between"
              p="md"
              className="border-b border-slate-200"
            >
              <Badge variant="light">
                {labels.orderStatuses[order.status]}
              </Badge>
              <Text fw={700}>
                {labels.total} {money(order.totalAmount)}
              </Text>
            </Group>
            <SellerTable minWidth={460}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{labels.productName}</Table.Th>
                  <Table.Th>{labels.unit}</Table.Th>
                  <Table.Th>{labels.quantity}</Table.Th>
                  <Table.Th ta="right">{labels.total}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {order.orderItems.map((item) => (
                  <Table.Tr key={item.id}>
                    <Table.Td>
                      {item.productName} · {item.sku}
                    </Table.Td>
                    <Table.Td>{item.unitName}</Table.Td>
                    <Table.Td>{item.quantity}</Table.Td>
                    <Table.Td
                      ta="right"
                      className="tabular-nums"
                    >
                      {money(item.lineTotal)}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </SellerTable>
            {order.payments.length > 0 && (
              <Stack
                gap={4}
                p="md"
                className="border-t border-slate-200"
              >
                {order.payments.map((payment) => (
                  <Text
                    key={payment.id}
                    size="sm"
                    fw={600}
                  >
                    {labels.received} {money(payment.amount)}
                  </Text>
                ))}
              </Stack>
            )}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
