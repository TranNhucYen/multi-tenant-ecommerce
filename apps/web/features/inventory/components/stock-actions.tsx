'use client';

import {
  Alert,
  Button,
  Checkbox,
  Group,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { moneyPattern, readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { useOrderRequest } from '@/features/orders/hooks/use-order-request';
import { orderLabels as orderText } from '@/features/orders/labels';
import { ErrorNotice } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useWarehouseRefresh } from '../hooks/use-warehouse-refresh';
import { inventoryLabels as copy } from '../labels';

export function StockActions({
  storeId,
  endpoint,
  quantity,
  canOpen,
}: {
  storeId: string;
  endpoint: string;
  quantity: number;
  canOpen: boolean;
}) {
  const [action, setAction] = useState<'opening' | 'damage'>();
  const [saved, setSaved] = useState(false);
  const done = () => {
    setAction(undefined);
    setSaved(true);
  };
  const refresh = useWarehouseRefresh(storeId);

  return (
    <Stack gap="xs">
      {saved && (
        <Text
          c="teal"
          role="status"
        >
          {copy.saved}
        </Text>
      )}
      {!action && (
        <Group>
          {canOpen && (
            <Button
              variant="light"
              onClick={() => {
                setAction('opening');
                setSaved(false);
              }}
            >
              {copy.opening}
            </Button>
          )}
          {quantity > 0 && (
            <Button
              variant="light"
              color="red"
              onClick={() => {
                setAction('damage');
                setSaved(false);
              }}
            >
              {copy.damage}
            </Button>
          )}
        </Group>
      )}
      {action === 'opening' && (
        <OpeningForm
          storeId={storeId}
          endpoint={endpoint}
          eligible={canOpen}
          refresh={refresh}
          done={done}
          close={() => setAction(undefined)}
        />
      )}
      {action === 'damage' && (
        <DamageForm
          storeId={storeId}
          endpoint={endpoint}
          quantity={quantity}
          refresh={refresh}
          done={done}
          close={() => setAction(undefined)}
        />
      )}
    </Stack>
  );
}

type ActionProps = {
  storeId: string;
  endpoint: string;
  refresh: () => Promise<unknown>;
  done: () => void;
  close: () => void;
};

function OpeningForm({
  storeId,
  endpoint,
  eligible,
  refresh,
  done,
  close,
}: ActionProps & { eligible: boolean }) {
  const write = useDocumentWrite(
    storeId,
    endpoint + '/opening-stock',
    'POST',
    refresh,
    done,
  );
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eligible) return;
    const fields = new FormData(event.currentTarget);
    write.submit({
      quantity: Number(readField(fields, 'quantity')),
      unitCost: readField(fields, 'unitCost'),
      note: readField(fields, 'note') || undefined,
    });
  }

  return (
    <form onSubmit={submit}>
      <Stack gap="sm">
        <Text size="sm">{copy.openingHint}</Text>
        <TextInput
          name="quantity"
          label={copy.baseQuantity}
          type="number"
          min={1}
          max={2147483647}
          step={1}
          disabled={write.pending}
          required
        />
        <TextInput
          name="unitCost"
          label={copy.openingCost}
          inputMode="decimal"
          pattern={moneyPattern}
          disabled={write.pending}
          required
        />
        <Textarea
          name="note"
          label={labels.note}
          maxLength={1000}
          disabled={write.pending}
        />
        <WriteReview
          error={write.error}
          uncertain={write.uncertain}
        />
        <Group>
          <Button
            type="submit"
            loading={write.pending}
            disabled={!eligible}
          >
            {copy.opening}
          </Button>
          <Button
            variant="subtle"
            disabled={write.pending}
            onClick={close}
          >
            {labels.cancel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

function DamageForm({
  storeId,
  endpoint,
  quantity,
  refresh,
  done,
  close,
}: ActionProps & { quantity: number }) {
  const write = useOrderRequest<
    { quantity: number; reason: string; fromSellableStock: true },
    unknown
  >(
    storeId,
    endpoint + '/damaged-stock',
    async () => {
      await refresh();
      done();
    },
    refresh,
  );
  const pending = write.pending || write.uncertain;
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const amount = Number(readField(fields, 'quantity'));
    if (
      !Number.isInteger(amount) ||
      amount < 1 ||
      amount > quantity ||
      !fields.has('confirmed')
    )
      return;
    write.submit({
      quantity: amount,
      reason: readField(fields, 'reason'),
      fromSellableStock: true,
    });
  }

  return (
    <form onSubmit={submit}>
      <Stack gap="sm">
        <TextInput
          name="quantity"
          label={copy.baseQuantity}
          type="number"
          min={1}
          max={quantity}
          step={1}
          disabled={pending}
          required
        />
        <Textarea
          name="reason"
          label={copy.damageReason}
          maxLength={1000}
          disabled={pending}
          required
        />
        <Checkbox
          name="confirmed"
          label={copy.damageConfirmation}
          disabled={pending}
          required
        />
        <ErrorNotice error={write.error} />
        {write.uncertain && <Alert color="yellow">{orderText.uncertain}</Alert>}
        <Group>
          {write.uncertain ? (
            <Button onClick={write.retry}>{orderText.retry}</Button>
          ) : (
            <Button
              type="submit"
              color="red"
              loading={write.pending}
              disabled={quantity === 0}
            >
              {copy.damage}
            </Button>
          )}
          <Button
            variant="subtle"
            disabled={pending}
            onClick={close}
          >
            {labels.cancel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
