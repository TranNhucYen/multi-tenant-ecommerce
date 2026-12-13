'use client';

import {
  Button,
  Checkbox,
  Group,
  Modal,
  Paper,
  Select,
  Stack,
  Textarea,
  Title,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { SubmitEvent } from 'react';
import { sellerApi, storePath } from '@/features/seller/api/client';
import type { Order } from '@/features/seller/api/types';
import { ErrorNotice } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { readField } from '../api';
import { orderLabels as orderText } from '../labels';

export function OrderStatusActions({
  storeId,
  order,
  refresh,
}: {
  storeId: string;
  order: Order;
  refresh: () => Promise<unknown>;
}) {
  const [open, dialog] = useDisclosure();
  const settings = useQuery({
    queryKey: ['seller', storeId, '/settings'],
    queryFn: () =>
      sellerApi<{ useProcessingStep: boolean }>(
        storePath(storeId, '/settings'),
      ),
    enabled: order.status === 'confirmed',
  });
  const endpoint = storePath(storeId, `/orders/${order.id}`);
  const update = useMutation({
    mutationFn: (fields: { status: string; note?: string }) =>
      sellerApi(`${endpoint}/status`, 'PATCH', fields),
    onSettled: refresh,
  });
  const cancel = useMutation({
    mutationFn: (fields: { reason: string; stockRecovered: boolean }) =>
      sellerApi(`${endpoint}/cancel`, 'POST', fields),
    onSuccess: dialog.close,
    onSettled: refresh,
  });
  const recovering = order.status === 'cancelled';
  const canCancel = order.status !== 'completed' || order.channel === 'pos';
  const statuses = {
    pending: ['confirmed'],
    confirmed: settings.data
      ? [settings.data.useProcessingStep ? 'processing' : 'completed']
      : ['processing', 'completed'],
    processing: ['completed'],
    completed: [],
    cancelled: [],
  } satisfies Record<Order['status'], Order['status'][]>;
  const options = statuses[order.status];

  function submitStatus(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const status = readField(fields, 'status');
    if (status)
      update.mutate({ status, note: readField(fields, 'note') || undefined });
  }

  function submitCancellation(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const reason = readField(fields, 'reason');
    if (reason)
      cancel.mutate({
        reason,
        stockRecovered: recovering || fields.has('recovered'),
      });
  }

  if (!options.length && !canCancel) return null;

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
          {labels.orderStatus}
        </Title>
        {options.length > 0 && (
          <form
            key={order.status}
            onSubmit={submitStatus}
          >
            <Stack gap="sm">
              <Select
                key={options.join(',')}
                name="status"
                label={orderText.updateStatus}
                data={options.map((status) => ({
                  value: status,
                  label: labels.orderStatuses[status],
                }))}
                defaultValue={options.length === 1 ? options[0] : null}
                allowDeselect={false}
                required
                disabled={order.status === 'confirmed' && settings.isPending}
              />
              <Textarea
                name="note"
                label={labels.note}
                maxLength={2000}
              />
              <ErrorNotice error={update.error} />
              <Button
                type="submit"
                loading={update.isPending}
                disabled={order.status === 'confirmed' && settings.isPending}
              >
                {labels.save}
              </Button>
            </Stack>
          </form>
        )}
        {canCancel && (
          <Button
            variant="subtle"
            color={recovering ? 'gray' : 'red'}
            onClick={() => {
              cancel.reset();
              dialog.open();
            }}
          >
            {recovering ? orderText.stockRecovered : orderText.cancelOrder}
          </Button>
        )}
      </Stack>
      <Modal
        opened={open}
        onClose={dialog.close}
        title={recovering ? orderText.stockRecovered : orderText.cancelOrder}
        closeOnEscape={!cancel.isPending}
        closeOnClickOutside={!cancel.isPending}
        withCloseButton={!cancel.isPending}
      >
        <form onSubmit={submitCancellation}>
          <Stack>
            <Textarea
              name="reason"
              label={recovering ? labels.note : orderText.cancelReason}
              maxLength={2000}
              required
            />
            {!recovering && (
              <Checkbox
                name="recovered"
                label={orderText.stockRecovered}
                description={orderText.stockRecoveredHint}
              />
            )}
            <ErrorNotice error={cancel.error} />
            <Group justify="end">
              <Button
                variant="default"
                onClick={dialog.close}
                disabled={cancel.isPending}
              >
                {labels.back}
              </Button>
              <Button
                type="submit"
                color={recovering ? undefined : 'red'}
                loading={cancel.isPending}
              >
                {recovering ? labels.save : orderText.cancelOrder}
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Paper>
  );
}
