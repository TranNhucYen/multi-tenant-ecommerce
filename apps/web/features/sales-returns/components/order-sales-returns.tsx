'use client';

import { Badge, Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { useState } from 'react';
import { minorAmount } from '@/features/orders/api';
import { money } from '@/features/seller/api/client';
import type { OrderDetail } from '@/features/seller/api/types';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { salesReturnLabels as copy } from '../labels';
import type { SalesReturn } from '../types';
import { CreateSalesReturn } from './create-sales-return';
import { SalesReturnDetails } from './sales-return-details';

function quantities(documents: SalesReturn[]) {
  const totals = new Map<string, number>();
  for (const { items } of documents) {
    for (const { orderItemId, quantity } of items) {
      totals.set(orderItemId, (totals.get(orderItemId) ?? 0) + quantity);
    }
  }
  return totals;
}

export function OrderSalesReturns({
  storeId,
  order,
  refresh,
}: {
  storeId: string;
  order: OrderDetail;
  refresh: () => Promise<unknown>;
}) {
  const endpoint = `/orders/${order.id}/sales-returns`;
  const returns = useStoreData<SalesReturn[]>(storeId, endpoint);
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState(false);
  const documents = returns.data ?? [];
  const reserved = quantities(
    documents.filter(({ status }) => status !== 'cancelled'),
  );
  const completed = quantities(
    documents.filter(({ status }) => status === 'completed'),
  );
  const canCreate =
    returns.isSuccess &&
    order.status === 'completed' &&
    order.orderItems.some(
      ({ id, quantity }) => quantity > (reserved.get(id) ?? 0),
    );

  return (
    <Paper
      withBorder
      p="md"
    >
      <Stack gap="sm">
        <Title
          order={2}
          fz="lg"
        >
          {copy.title}
        </Title>
        <ErrorNotice error={returns.error} />
        {returns.isPending && <Pending />}
        {returns.isSuccess && !documents.length && (
          <Empty>{copy.noReturns}</Empty>
        )}
        {saved && (
          <Text
            c="teal"
            role="status"
          >
            {copy.created}
          </Text>
        )}
        {canCreate && !creating && (
          <Button
            variant="light"
            w="fit-content"
            onClick={() => {
              setSaved(false);
              setCreating(true);
            }}
          >
            {copy.create}
          </Button>
        )}
        {creating && (
          <CreateSalesReturn
            storeId={storeId}
            endpoint={endpoint}
            order={order}
            reserved={reserved}
            eligible={canCreate}
            refresh={refresh}
            close={() => setCreating(false)}
            done={() => {
              setCreating(false);
              setSaved(true);
            }}
          />
        )}
        {documents.map((document) => {
          const current = new Map(
            document.items.map(({ orderItemId, quantity }) => [
              orderItemId,
              quantity,
            ]),
          );
          const canRefundShipping =
            (minorAmount(order.shippingFee) ?? 0n) > 0n &&
            order.orderItems.every(
              ({ id, quantity }) =>
                (completed.get(id) ?? 0) + (current.get(id) ?? 0) === quantity,
            );
          return (
            <SalesReturnCard
              key={document.id}
              storeId={storeId}
              endpoint={`${endpoint}/${document.id}`}
              order={order}
              document={document}
              canRefundShipping={canRefundShipping}
              refresh={refresh}
            />
          );
        })}
      </Stack>
    </Paper>
  );
}

function SalesReturnCard({
  storeId,
  endpoint,
  order,
  document,
  canRefundShipping,
  refresh,
}: {
  storeId: string;
  endpoint: string;
  order: OrderDetail;
  document: SalesReturn;
  canRefundShipping: boolean;
  refresh: () => Promise<unknown>;
}) {
  const [visited, setVisited] = useState(false);
  return (
    <Paper
      withBorder
      p="sm"
    >
      <Stack gap="xs">
        <Group justify="space-between">
          <Text
            size="sm"
            fw={650}
          >
            {document.code}
          </Text>
          <Badge variant="light">{copy.statuses[document.status]}</Badge>
        </Group>
        <Text
          size="sm"
          c="dimmed"
        >
          {new Date(document.createdAt).toLocaleString('vi-VN')}
        </Text>
        {document.status === 'completed' && (
          <Group gap="sm">
            <Text size="sm">
              {copy.approved} · {money(document.refundAmount)}
            </Text>
            <Text size="sm">
              {copy.refunded} · {money(document.refundedAmount)}
            </Text>
            <Text
              size="sm"
              fw={650}
            >
              {copy.outstanding} · {money(document.remainingRefundAmount)}
            </Text>
          </Group>
        )}
        <details
          onToggle={(event) => {
            if (event.currentTarget.open) setVisited(true);
          }}
        >
          <summary className="cursor-pointer py-2 text-sm font-semibold">
            {copy.details}
          </summary>
          {visited && (
            <SalesReturnDetails
              storeId={storeId}
              endpoint={endpoint}
              order={order}
              canRefundShipping={canRefundShipping}
              refresh={refresh}
            />
          )}
        </details>
      </Stack>
    </Paper>
  );
}
