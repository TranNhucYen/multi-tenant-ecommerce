'use client';

import {
  Alert,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { orderLabels } from '@/features/orders/labels';
import { money } from '@/features/seller/api/client';
import { ErrorNotice } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { cashEntrySource } from '../entry-source';
import { useCashLedgerRefresh } from '../hooks/use-cash-ledger-refresh';
import { cashLedgerLabels as copy } from '../labels';
import type { CashEntry } from '../types';

export function ReverseCashModal({
  storeId,
  entry,
  method,
  onClose,
  onSuccess,
}: {
  storeId: string;
  entry: CashEntry;
  method?: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [reason, setReason] = useState('');
  const [invalid, setInvalid] = useState(false);
  const refresh = useCashLedgerRefresh(storeId);
  const write = useDocumentWrite(
    storeId,
    `/cash-ledger/entries/${entry.id}/reverse`,
    'POST',
    refresh,
    onSuccess,
  );
  const locked = write.pending || write.uncertain;
  const { note } = cashEntrySource(entry);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = readField(new FormData(event.currentTarget), 'reason');
    if (locked) return;
    setInvalid(!reason);
    if (!reason) return;
    setReason(reason);
    write.submit({ reason });
  }

  return (
    <Modal
      opened
      onClose={() => {
        if (!locked) onClose();
      }}
      closeOnClickOutside={!locked}
      closeOnEscape={!locked}
      withCloseButton={!locked}
      title={copy.reverse}
      closeButtonProps={{ 'aria-label': copy.close }}
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          <Text fw={650}>
            {copy.originalEntry(entry.id)} · {copy.types[entry.type]}{' '}
            {money(entry.amount)}
          </Text>
          {method && <Text size="sm">{method}</Text>}
          {note && <Text size="sm">{note}</Text>}
          <Text
            size="sm"
            c="dimmed"
          >
            {copy.reversalHelp}
          </Text>
          <Textarea
            name="reason"
            label={copy.reversalReason}
            maxLength={2000}
            error={invalid ? copy.reversalReasonRequired : undefined}
            disabled={locked}
            required
          />
          <ErrorNotice error={write.error} />
          {write.uncertain && (
            <Alert color="yellow">{orderLabels.uncertain}</Alert>
          )}
          <Group justify="end">
            <Button
              variant="default"
              onClick={onClose}
              disabled={locked}
            >
              {labels.cancel}
            </Button>
            {write.uncertain ? (
              <Button onClick={() => write.submit({ reason })}>
                {orderLabels.retry}
              </Button>
            ) : (
              <Button
                type="submit"
                loading={write.pending}
              >
                {copy.reverse}
              </Button>
            )}
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
