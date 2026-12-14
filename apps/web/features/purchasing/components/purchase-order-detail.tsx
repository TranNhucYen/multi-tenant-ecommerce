'use client';

import {
  Alert,
  Anchor,
  Badge,
  Button,
  Checkbox,
  Group,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import Link from 'next/link';
import { useState, type SubmitEvent } from 'react';
import { useWarehouseRefresh } from '@/features/inventory/hooks/use-warehouse-refresh';
import { inventoryLabels } from '@/features/inventory/labels';
import { catalogVariants } from '@/features/inventory/types';
import { readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { money, storePage } from '@/features/seller/api/client';
import type { Product } from '@/features/seller/api/types';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import { ErrorNotice, Pending } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { purchasingLabels as copy } from '../labels';
import type { PurchaseOrder } from '../types';
import { EndPurchaseReceiving } from './end-purchase-receiving';
import { PurchaseInvoiceList } from './purchase-invoices';

export function PurchaseOrderDetail({
  storeId,
  orderId,
}: {
  storeId: string;
  orderId: string;
}) {
  const endpoint = `/purchase-orders/${orderId}`;
  const order = useStoreData<PurchaseOrder>(storeId, endpoint);
  const products = useStoreData<Product[]>(storeId, '/products');
  const variants = new Map(
    catalogVariants(products.data ?? []).map((variant) => [
      variant.id,
      variant,
    ]),
  );
  const refresh = useWarehouseRefresh(
    storeId,
    '/purchase-orders',
    '/purchase-invoices',
  );
  const [placing, setPlacing] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [endAction, setEndAction] = useState<
    'cancel' | 'stop-receiving' | null
  >(null);
  const [notice, setNotice] = useState('');
  const hasReceipts = order.data?.items.some(
    ({ receivedQuantity }) => receivedQuantity > 0,
  );
  const canReceive =
    order.data?.status === 'ordered' && !order.data.receivingStopped;
  const place = useDocumentWrite(
    storeId,
    endpoint + '/order',
    'POST',
    refresh,
    () => {
      setPlacing(false);
      setNotice(copy.orderPlaced);
    },
  );

  return (
    <Stack gap="md">
      <SellerPageHeader title={order.data?.code ?? copy.orders}>
        <Button
          component={Link}
          href={storePage(storeId, 'purchase-orders')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      {order.isPending && <Pending />}
      <ErrorNotice error={order.error} />
      {notice && (
        <Text
          c="teal"
          role="status"
        >
          {notice}
        </Text>
      )}
      {order.data && (
        <>
          <Group>
            <Badge variant="light">
              {order.data.receivingStopped
                ? copy.receivingStopped
                : copy.orderStatuses[order.data.status]}
            </Badge>
            <Text fw={600}>{order.data.supplier.name}</Text>
            <Text size="sm">
              {labels.total} · {money(order.data.totalAmount)}
            </Text>
          </Group>
          {order.data.note && (
            <Text
              size="sm"
              className="whitespace-pre-wrap [overflow-wrap:anywhere]"
            >
              {order.data.note}
            </Text>
          )}
          <Paper withBorder>
            <SellerTable minWidth={800}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{inventoryLabels.variant}</Table.Th>
                  <Table.Th>{labels.unit}</Table.Th>
                  <Table.Th ta="right">{copy.ordered}</Table.Th>
                  <Table.Th ta="right">{copy.received}</Table.Th>
                  <Table.Th ta="right">{copy.remaining}</Table.Th>
                  <Table.Th ta="right">{copy.unitCost}</Table.Th>
                  <Table.Th>{copy.receivedStock}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {order.data.items.map((line) => {
                  const variant = variants.get(line.variantId);
                  return (
                    <Table.Tr key={line.id}>
                      <Table.Td>
                        <Anchor
                          component={Link}
                          href={storePage(
                            storeId,
                            `inventory/${line.variantId}`,
                          )}
                          underline="always"
                        >
                          {variant?.productName && variant.productName + ' · '}
                          {line.variantName} · {line.sku}
                        </Anchor>
                      </Table.Td>
                      <Table.Td>
                        {line.unitName}
                        {line.conversionRate > 1 && ` × ${line.conversionRate}`}
                      </Table.Td>
                      <Table.Td ta="right">{line.quantity}</Table.Td>
                      <Table.Td ta="right">{line.receivedQuantity}</Table.Td>
                      <Table.Td ta="right">
                        {line.quantity - line.receivedQuantity}
                      </Table.Td>
                      <Table.Td ta="right">{money(line.unitCost)}</Table.Td>
                      <Table.Td>
                        {variant && (
                          <Text size="sm">
                            {variant.inventory}{' '}
                            {variant.units.find(({ isBase }) => isBase)?.name} ·{' '}
                            {money(variant.costPrice)}
                          </Text>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </SellerTable>
          </Paper>
          <WriteReview
            error={place.error}
            uncertain={place.uncertain}
          />
          {order.data.status === 'draft' &&
            (placing ? (
              <Paper
                withBorder
                p="md"
              >
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    place.submit({});
                  }}
                >
                  <Stack gap="sm">
                    <Checkbox
                      label={copy.place}
                      disabled={place.pending}
                      required
                    />
                    <Group>
                      <Button
                        type="submit"
                        loading={place.pending}
                      >
                        {copy.place}
                      </Button>
                      <Button
                        variant="subtle"
                        onClick={() => setPlacing(false)}
                        disabled={place.pending}
                      >
                        {labels.back}
                      </Button>
                    </Group>
                  </Stack>
                </form>
              </Paper>
            ) : (
              <Button
                w="fit-content"
                onClick={() => setPlacing(true)}
              >
                {copy.place}
              </Button>
            ))}
          {!receiving &&
            !placing &&
            (canReceive || order.data.status === 'draft') && (
              <Group gap="sm">
                {canReceive && (
                  <Button
                    onClick={() => {
                      setNotice('');
                      setReceiving(true);
                    }}
                  >
                    {copy.receive}
                  </Button>
                )}
                <Button
                  variant="light"
                  color={hasReceipts ? 'orange' : 'red'}
                  onClick={() => {
                    setNotice('');
                    setEndAction(hasReceipts ? 'stop-receiving' : 'cancel');
                  }}
                >
                  {hasReceipts ? copy.stopReceiving : copy.cancelPurchaseOrder}
                </Button>
              </Group>
            )}
          {receiving && (
            <ReceiveBatch
              storeId={storeId}
              endpoint={endpoint}
              order={order.data}
              refresh={refresh}
              close={() => setReceiving(false)}
              done={() => {
                setReceiving(false);
                setNotice(copy.receiptSaved);
              }}
            />
          )}
          <PurchaseInvoiceList
            storeId={storeId}
            order={order.data}
          />
          {endAction && (
            <EndPurchaseReceiving
              storeId={storeId}
              endpoint={endpoint}
              action={endAction}
              refresh={refresh}
              close={() => setEndAction(null)}
              done={(message) => {
                setEndAction(null);
                setNotice(message);
              }}
            />
          )}
        </>
      )}
    </Stack>
  );
}

function ReceiveBatch({
  storeId,
  endpoint,
  order,
  close,
  done,
  refresh,
}: {
  storeId: string;
  endpoint: string;
  order: PurchaseOrder;
  close: () => void;
  done: () => void;
  refresh: () => Promise<unknown>;
}) {
  const [invalid, setInvalid] = useState(false);
  const write = useDocumentWrite(
    storeId,
    endpoint + '/receive',
    'POST',
    refresh,
    done,
  );
  const available = order.status === 'ordered' && !order.receivingStopped;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!available || write.pending) return;
    const data = new FormData(event.currentTarget);
    if (write.uncertain && !data.has('reconciled')) return;
    const batch = order.items
      .map((line) => ({
        variantId: line.variantId,
        quantity: Number(readField(data, line.variantId)),
        remaining: line.quantity - line.receivedQuantity,
      }))
      .filter(({ quantity }) => quantity !== 0);
    const valid =
      batch.length > 0 &&
      batch.every(
        ({ quantity, remaining }) =>
          Number.isInteger(quantity) &&
          quantity >= 1 &&
          quantity <= Math.min(remaining, 1_000_000),
      );
    setInvalid(!valid);
    if (valid)
      write.submit({
        items: batch.map(({ variantId, quantity }) => ({
          variantId,
          quantity,
        })),
      });
  }

  return (
    <Paper
      withBorder
      p="md"
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          <Title
            order={2}
            size="h4"
          >
            {copy.receiveBatch}
          </Title>
          {order.items.map((line) => {
            const remaining = line.quantity - line.receivedQuantity;
            return (
              <TextInput
                key={line.id}
                name={line.variantId}
                label={`${line.variantName} · ${line.sku}`}
                description={`${copy.quantityThisBatch} · ${copy.remaining} ${remaining} ${line.unitName}`}
                type="number"
                min={0}
                max={Math.min(remaining, 1_000_000)}
                step={1}
                defaultValue="0"
                disabled={!available || write.pending || remaining === 0}
              />
            );
          })}
          {invalid && (
            <Alert
              color="red"
              role="alert"
            >
              {copy.invalidReceipt}
            </Alert>
          )}
          <WriteReview
            error={write.error}
            uncertain={write.uncertain}
          />
          {write.uncertain && available && (
            <Checkbox
              name="reconciled"
              label={copy.reconcile}
              required
            />
          )}
          <Group>
            <Button
              type="submit"
              loading={write.pending}
              disabled={!available}
            >
              {copy.receiveBatch}
            </Button>
            <Button
              variant="subtle"
              onClick={close}
              disabled={write.pending}
            >
              {labels.back}
            </Button>
          </Group>
        </Stack>
      </form>
    </Paper>
  );
}
