'use client';

import {
  Anchor,
  Badge,
  Button,
  Checkbox,
  Group,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import Link from 'next/link';
import { useState, type SubmitEvent } from 'react';
import { minorAmount, moneyPattern, readField } from '@/features/orders/api';
import { OrderMoneyAction } from '@/features/orders/components/order-money-action';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { money, storePage } from '@/features/seller/api/client';
import type { OrderDetail } from '@/features/seller/api/types';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { shippingLabels as copy } from '../labels';
import {
  canInspect,
  shipmentTransitions,
  trackingUrl,
  type Shipment,
  type ShipmentStatus,
  type ShippingCarrier,
} from '../types';
import { ReturnInspection } from './return-inspection';

export function OrderShipping({
  storeId,
  order,
  refresh,
}: {
  storeId: string;
  order: OrderDetail;
  refresh: () => Promise<unknown>;
}) {
  const endpoint = `/orders/${order.id}/shipments`;
  const shipments = useStoreData<Shipment[]>(storeId, endpoint);
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState(false);
  const canCreate =
    shipments.data?.every(({ status }) => canInspect(status)) &&
    (order.status === 'confirmed' || order.status === 'processing');

  return (
    <Paper
      withBorder
      p="md"
    >
      <Stack gap="sm">
        <Group justify="space-between">
          <Title
            order={2}
            fz="lg"
          >
            {copy.title}
          </Title>
          <Text size="sm">
            {copy.customerFee} · {money(order.shippingFee)}
          </Text>
        </Group>
        <ErrorNotice error={shipments.error} />
        {shipments.isPending && <Pending />}
        {shipments.data?.length === 0 && <Empty>{copy.noShipments}</Empty>}
        {saved && (
          <Text
            c="teal"
            role="status"
          >
            {copy.shipmentSaved}
          </Text>
        )}
        {canCreate && !order.shippingAddress?.trim() && (
          <Text size="sm">{copy.noAddress}</Text>
        )}
        {canCreate && order.shippingAddress?.trim() && !creating && (
          <Button
            variant="light"
            w="fit-content"
            onClick={() => {
              setSaved(false);
              setCreating(true);
            }}
          >
            {shipments.data?.length ? copy.reship : copy.newShipment}
          </Button>
        )}
        {creating && (
          <ShipmentForm
            storeId={storeId}
            endpoint={endpoint}
            eligible={Boolean(
              canCreate && order.shippingAddress?.trim() && shipments.isSuccess,
            )}
            refresh={refresh}
            close={() => setCreating(false)}
            done={() => {
              setCreating(false);
              setSaved(true);
            }}
          />
        )}
        {shipments.data?.map((shipment) => (
          <ShipmentCard
            key={shipment.id}
            storeId={storeId}
            endpoint={`${endpoint}/${shipment.id}`}
            order={order}
            shipment={shipment}
            refresh={refresh}
          />
        ))}
      </Stack>
    </Paper>
  );
}

function ShipmentForm({
  storeId,
  endpoint,
  eligible,
  refresh,
  close,
  done,
}: {
  storeId: string;
  endpoint: string;
  eligible: boolean;
  refresh: () => Promise<unknown>;
  close: () => void;
  done: () => void;
}) {
  const carriers = useStoreData<ShippingCarrier[]>(
    storeId,
    '/shipping-carriers',
  );
  const active = carriers.data?.filter(({ isActive }) => isActive) ?? [];
  const write = useDocumentWrite(storeId, endpoint, 'POST', refresh, done);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eligible) return;
    const data = new FormData(event.currentTarget);
    const carrierId = readField(data, 'carrierId');
    if (!active.some(({ id }) => id === carrierId)) return;
    write.submit({
      carrierId,
      shippingCost: readField(data, 'shippingCost') || '0',
      collectOnDelivery: data.has('collectOnDelivery'),
      trackingCode: readField(data, 'trackingCode') || undefined,
      note: readField(data, 'note') || undefined,
    });
  }

  return (
    <form onSubmit={submit}>
      <Stack gap="sm">
        <ErrorNotice error={carriers.error} />
        {carriers.isPending && <Pending />}
        {carriers.isSuccess && !active.length && (
          <Text size="sm">
            {copy.noCarriers}{' '}
            <Anchor
              component={Link}
              href={storePage(storeId, 'settings/shipping-carriers')}
            >
              {copy.carriers}
            </Anchor>
          </Text>
        )}
        {active.length > 0 && (
          <>
            <Select
              name="carrierId"
              label={copy.carriers}
              data={active.map(({ id, name }) => ({ value: id, label: name }))}
              allowDeselect={false}
              defaultValue={active[0]?.id}
              disabled={write.pending}
              required
            />
            <TextInput
              name="trackingCode"
              label={copy.trackingCode}
              maxLength={150}
              disabled={write.pending}
            />
            <TextInput
              name="shippingCost"
              label={copy.cost}
              inputMode="decimal"
              pattern={moneyPattern}
              defaultValue="0"
              disabled={write.pending}
              required
            />
            <Checkbox
              name="collectOnDelivery"
              label={copy.collect}
              disabled={write.pending}
            />
            <Textarea
              name="note"
              label={labels.note}
              maxLength={2000}
              disabled={write.pending}
            />
          </>
        )}
        <WriteReview
          error={write.error}
          uncertain={write.uncertain}
        />
        <Group>
          <Button
            type="submit"
            loading={write.pending}
            disabled={!eligible || !carriers.isSuccess || !active.length}
          >
            {copy.newShipment}
          </Button>
          <Button
            variant="subtle"
            onClick={close}
            disabled={write.pending}
          >
            {labels.cancel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

function ShipmentCard({
  storeId,
  endpoint,
  order,
  shipment,
  refresh,
}: {
  storeId: string;
  endpoint: string;
  order: OrderDetail;
  shipment: Shipment;
  refresh: () => Promise<unknown>;
}) {
  const url = trackingUrl(shipment);
  const cod = minorAmount(shipment.codAmount) ?? 0n;
  const settled = order.payments.reduce(
    (total, payment) =>
      payment.note?.startsWith(`COD settlement for shipment ${shipment.id} | `)
        ? total + (minorAmount(payment.amount) ?? 0n)
        : total,
    0n,
  );
  const outstanding = cod > settled ? cod - settled : 0n;
  const orderBalance =
    (minorAmount(order.totalAmount) ?? 0n) -
    order.payments.reduce(
      (total, payment) => total + (minorAmount(payment.amount) ?? 0n),
      0n,
    );
  const transitions = shipmentTransitions[shipment.status].filter(
    (status) => status !== 'picked_up' || order.status !== 'cancelled',
  );

  return (
    <Paper
      withBorder
      p="sm"
    >
      <Stack gap="sm">
        <Group
          justify="space-between"
          align="start"
        >
          <Stack gap={2}>
            <Text fw={650}>
              {shipment.carrier.name} · #{shipment.id}
            </Text>
            <Text
              size="sm"
              c="dimmed"
            >
              {new Date(shipment.createdAt).toLocaleString('vi-VN')}
            </Text>
          </Stack>
          <Badge variant="light">{copy.statuses[shipment.status]}</Badge>
        </Group>
        {shipment.trackingCode && (
          <Group gap="xs">
            <Text size="sm">
              {copy.trackingCode} · {shipment.trackingCode}
            </Text>
            {url && (
              <Anchor
                size="sm"
                href={url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {copy.track}
              </Anchor>
            )}
          </Group>
        )}
        <Text size="sm">
          {copy.cost} · {money(shipment.shippingCost)}
        </Text>
        <Text size="sm">
          {copy.expectedCod} · {money(shipment.codAmount)}
        </Text>
        {shipment.note && <Text size="sm">{shipment.note}</Text>}
        {shipment.events.length > 0 && (
          <Stack gap={4}>
            <Text
              fw={600}
              size="sm"
            >
              {copy.history}
            </Text>
            {shipment.events.map(({ id, status, occurredAt, note }) => (
              <Stack
                key={id}
                gap={2}
                pl="xs"
                className="border-l border-slate-200"
              >
                <Text size="sm">
                  {copy.statuses[status]} ·{' '}
                  {new Date(occurredAt).toLocaleString('vi-VN')}
                </Text>
                {note && (
                  <Text
                    size="sm"
                    c="dimmed"
                  >
                    {note}
                  </Text>
                )}
              </Stack>
            ))}
          </Stack>
        )}
        {(transitions.length > 0 || shipment.events.length > 0) && (
          <ShipmentStatusForm
            storeId={storeId}
            endpoint={endpoint}
            transitions={transitions}
            refresh={refresh}
          />
        )}
        {canInspect(shipment.status) && (
          <ReturnInspection
            storeId={storeId}
            endpoint={endpoint}
            order={order}
            shipment={shipment}
            refresh={refresh}
          />
        )}
        {shipment.status === 'delivered' && cod > 0n && (
          <Stack gap={4}>
            <Text size="sm">
              {copy.settledCod} · {displayMinor(settled)}
            </Text>
            <Text size="sm">
              {copy.codOutstanding} · {displayMinor(outstanding)}
            </Text>
            <OrderMoneyAction
              storeId={storeId}
              endpoint={`${endpoint}/cod-settlements`}
              maximum={orderBalance < outstanding ? orderBalance : outstanding}
              action={copy.settleCod}
              confirmation={copy.settlementRecorded}
              available={
                order.status !== 'cancelled' &&
                order.paymentStatus !== 'refunded'
              }
              refresh={refresh}
            />
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}

function displayMinor(amount: bigint) {
  return money(
    amount % 100n === 0n
      ? String(amount / 100n)
      : `${amount / 100n}.${String(amount % 100n).padStart(2, '0')}`,
  );
}

function ShipmentStatusForm({
  storeId,
  endpoint,
  transitions,
  refresh,
}: {
  storeId: string;
  endpoint: string;
  transitions: ShipmentStatus[];
  refresh: () => Promise<unknown>;
}) {
  const [version, setVersion] = useState(0);
  const [saved, setSaved] = useState(false);
  const write = useDocumentWrite(
    storeId,
    `${endpoint}/status`,
    'PATCH',
    refresh,
    () => {
      setVersion((current) => current + 1);
      setSaved(true);
    },
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const status = transitions.find(
      (option) => option === readField(data, 'status'),
    );
    if (!status) return;
    setSaved(false);
    write.submit({ status, note: readField(data, 'note') || undefined });
  }

  return (
    <Stack gap="xs">
      {saved && (
        <Text
          c="teal"
          size="sm"
          role="status"
        >
          {copy.statusUpdated}
        </Text>
      )}
      <WriteReview
        error={write.error}
        uncertain={write.uncertain}
      />
      {transitions.length > 0 && (
        <form
          key={version}
          onSubmit={submit}
        >
          <Stack gap="xs">
            <Select
              name="status"
              label={copy.status}
              data={transitions.map((value) => ({
                value,
                label: copy.statuses[value],
              }))}
              disabled={write.pending}
              required
            />
            <Textarea
              name="note"
              label={labels.note}
              maxLength={2000}
              disabled={write.pending}
            />
            <Button
              type="submit"
              variant="light"
              w="fit-content"
              loading={write.pending}
            >
              {copy.updateStatus}
            </Button>
          </Stack>
        </form>
      )}
    </Stack>
  );
}
