'use client';

import {
  Badge,
  Button,
  Group,
  Paper,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { OrderSalesReturns } from '@/features/sales-returns/components/order-sales-returns';
import { OrderShipping } from '@/features/shipping/components/order-shipping';
import { money, storePage } from '@/features/seller/api/client';
import type { OrderDetail } from '@/features/seller/api/types';
import { SellerPageHeader } from '@/features/seller/components/page-header';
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
import { orderLabels as orderText } from '../labels';
import { OrderInvoice } from './order-invoice';
import { OrderPayments } from './order-payments';
import { OrderStatusActions } from './order-status-actions';

export function OrderDetails({
  storeId,
  orderId,
}: {
  storeId: string;
  orderId: string;
}) {
  const endpoint = `/orders/${orderId}`;
  const orderQuery = useStoreData<OrderDetail>(storeId, endpoint);
  const client = useQueryClient();
  const order = orderQuery.data;
  const refresh = () =>
    Promise.all(
      [
        '/orders',
        endpoint,
        `${endpoint}/payments`,
        `${endpoint}/shipments`,
        `${endpoint}/sales-returns`,
        '/products',
      ].map((path) =>
        client.invalidateQueries({ queryKey: storeQueryKey(storeId, path) }),
      ),
    );
  const refreshReturns = () =>
    Promise.all([
      refresh(),
      client.invalidateQueries({
        predicate: ({ queryKey }) =>
          queryKey[0] === 'seller' &&
          queryKey[1] === storeId &&
          typeof queryKey[2] === 'string' &&
          queryKey[2].startsWith(`${endpoint}/sales-returns/`),
      }),
    ]);

  return (
    <Stack gap="md">
      <SellerPageHeader title={order?.code ?? labels.orders}>
        <Button
          component={Link}
          href={storePage(storeId, 'orders')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      {orderQuery.isPending && <Pending />}
      <ErrorNotice error={orderQuery.error} />
      {order && (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(300px,33%)]">
          <Stack
            gap="md"
            miw={0}
          >
            <Paper withBorder>
              <Stack
                p="md"
                gap="xs"
              >
                <Group justify="space-between">
                  <Group gap="xs">
                    <Badge variant="light">
                      {orderText.channels[order.channel]}
                    </Badge>
                    <Badge variant="light">
                      {labels.orderStatuses[order.status]}
                    </Badge>
                  </Group>
                  <Text fw={650}>
                    {labels.total} {money(order.totalAmount)}
                  </Text>
                </Group>
                <Text size="sm">
                  {new Date(order.createdAt).toLocaleString('vi-VN')}
                </Text>
                {order.receiverName && (
                  <Text size="sm">
                    {order.receiverName}
                    {order.receiverPhone ? ` · ${order.receiverPhone}` : ''}
                  </Text>
                )}
                {order.shippingAddress && (
                  <Text size="sm">{order.shippingAddress}</Text>
                )}
                {order.note && (
                  <Text size="sm">
                    {labels.note} {order.note}
                  </Text>
                )}
              </Stack>
              <SellerTable
                minWidth={460}
                scroll={{
                  label: orderText.orderLines,
                  maxHeight: 'min(26rem, 48dvh)',
                }}
              >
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
                      <Table.Td ta="right">{money(item.lineTotal)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </SellerTable>
            </Paper>
            <OrderShipping
              storeId={storeId}
              order={order}
              refresh={refresh}
            />
            <OrderSalesReturns
              storeId={storeId}
              order={order}
              refresh={refreshReturns}
            />
            <Paper
              withBorder
              p="md"
            >
              <Stack gap="sm">
                <Title
                  order={2}
                  fz="lg"
                >
                  {orderText.statusHistory}
                </Title>
                {!order.orderStatusLogs.length && <Empty />}
                {[...order.orderStatusLogs].reverse().map((entry) => (
                  <Stack
                    key={entry.id}
                    gap={3}
                    pt="xs"
                    className="border-t border-slate-200"
                  >
                    <Group justify="space-between">
                      <Text
                        fw={600}
                        size="sm"
                      >
                        {labels.orderStatuses[entry.status]}
                      </Text>
                      <Text
                        c="dimmed"
                        size="xs"
                      >
                        {new Date(entry.createdAt).toLocaleString('vi-VN')}
                      </Text>
                    </Group>
                    {entry.note && <Text size="sm">{entry.note}</Text>}
                  </Stack>
                ))}
              </Stack>
            </Paper>
          </Stack>
          <Stack
            gap="md"
            miw={0}
          >
            <OrderStatusActions
              storeId={storeId}
              order={order}
              refresh={refresh}
            />
            <OrderPayments
              storeId={storeId}
              order={order}
              refresh={refresh}
            />
            <OrderInvoice
              storeId={storeId}
              order={order}
              refresh={refresh}
            />
          </Stack>
        </div>
      )}
    </Stack>
  );
}
