'use client';

import { Button, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import type { SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { purchasingLabels as copy } from '../labels';

export function EndPurchaseReceiving({
  storeId,
  endpoint,
  action,
  refresh,
  close,
  done,
}: {
  storeId: string;
  endpoint: string;
  action: 'cancel' | 'stop-receiving';
  refresh: () => Promise<unknown>;
  close: () => void;
  done: (notice: string) => void;
}) {
  const cancelling = action === 'cancel';
  const title = cancelling ? copy.cancelPurchaseOrder : copy.stopReceiving;
  const write = useDocumentWrite(
    storeId,
    `${endpoint}/${action}`,
    'POST',
    refresh,
    () =>
      done(
        cancelling
          ? copy.purchaseOrderCancelled
          : copy.purchaseReceivingStopped,
      ),
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = readField(new FormData(event.currentTarget), 'reason');
    if (reason) write.submit({ reason });
  }

  return (
    <Modal
      opened
      title={title}
      onClose={() => {
        if (!write.pending) close();
      }}
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          <Text size="sm">
            {cancelling ? copy.cancelPurchaseHint : copy.stopReceivingHint}
          </Text>
          <Textarea
            name="reason"
            label={
              cancelling ? copy.cancelPurchaseReason : copy.stopReceivingReason
            }
            maxLength={2000}
            required
            disabled={write.pending}
          />
          <WriteReview
            error={write.error}
            uncertain={write.uncertain}
          />
          <Group>
            <Button
              type="submit"
              color={cancelling ? 'red' : 'orange'}
              loading={write.pending}
            >
              {title}
            </Button>
            <Button
              variant="subtle"
              disabled={write.pending}
              onClick={close}
            >
              {labels.back}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
