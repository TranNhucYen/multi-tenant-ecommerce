'use client';

import {
  Alert,
  Button,
  Checkbox,
  Group,
  Paper,
  Select,
  Stack,
  Table,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { inventoryLabels } from '@/features/inventory/labels';
import { minorAmount, moneyPattern, readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { orderLabels as orderText } from '@/features/orders/labels';
import { money } from '@/features/seller/api/client';
import type { PaymentMethod } from '@/features/seller/api/types';
import { SellerTable } from '@/features/seller/components/seller-table';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { purchasingLabels as copy } from '../labels';
import type { PurchaseCashEntry } from '../types';

export function PurchaseSettlement({
  storeId,
  endpoint,
  history,
  balance,
  maximum,
  refund = false,
  enabled,
  refresh,
}: {
  storeId: string;
  endpoint: string;
  history?: PurchaseCashEntry[];
  balance: string;
  maximum: bigint;
  refund?: boolean;
  enabled: boolean;
  refresh: () => Promise<unknown>;
}) {
  const methodPath = refund
    ? '/purchase-returns/refund-payment-methods'
    : '/payment-methods';
  const methods = useStoreData<PaymentMethod[]>(storeId, methodPath);
  const options = methods.data?.filter(({ type }) => type !== 'cod') ?? [];
  const [version, setVersion] = useState(0);
  const [saved, setSaved] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const [snapshot, setSnapshot] = useState<string>();
  const write = useDocumentWrite(storeId, endpoint, 'POST', refresh, () => {
    setSnapshot(undefined);
    setVersion((current) => current + 1);
    setSaved(true);
  });
  const stale = snapshot !== undefined && snapshot !== balance;
  const review = stale || write.uncertain;
  const canSubmit =
    enabled && maximum > 0n && options.length > 0 && history !== undefined;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit || write.pending) return;
    const data = new FormData(event.currentTarget);
    if (review && !data.has('reconciled')) return;
    const amount = readField(data, 'amount');
    const units = minorAmount(amount);
    if (!units || units > maximum) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSaved(false);
    setSnapshot(balance);
    write.submit({
      paymentMethodId: readField(data, 'paymentMethodId'),
      amount,
      [refund ? 'expectedRefundedAmount' : 'expectedPaidAmount']: balance,
      note: readField(data, 'note') || undefined,
    });
  }

  return (
    <Paper withBorder>
      <Stack
        gap="sm"
        p="md"
      >
        <Title
          order={2}
          size="h4"
        >
          {refund ? copy.refundHistory : copy.paymentHistory}
        </Title>
        {saved && (
          <Text
            c="teal"
            role="status"
          >
            {refund ? copy.refundSaved : copy.paymentSaved}
          </Text>
        )}
        {history?.length === 0 && <Empty />}
        <WriteReview
          error={write.error}
          uncertain={write.uncertain}
        />
        {enabled && maximum > 0n && (
          <>
            <ErrorNotice error={methods.error} />
            {methods.isPending && <Pending />}
            {methods.isSuccess && !options.length && (
              <Text size="sm">{orderText.noMethods}</Text>
            )}
          </>
        )}
      </Stack>
      {Boolean(history?.length) && (
        <SellerTable minWidth={510}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{inventoryLabels.date}</Table.Th>
              <Table.Th>{labels.paymentMethods}</Table.Th>
              <Table.Th>{labels.note}</Table.Th>
              <Table.Th ta="right">{orderText.amount}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {history?.map((entry) => (
              <Table.Tr key={entry.id}>
                <Table.Td>
                  {new Date(entry.occurredAt).toLocaleString('vi-VN')}
                </Table.Td>
                <Table.Td>
                  {methods.data?.find(({ id }) => id === entry.paymentMethodId)
                    ?.name ?? orderText.unknownMethod(entry.paymentMethodId)}
                </Table.Td>
                <Table.Td>{entry.note}</Table.Td>
                <Table.Td ta="right">{money(entry.amount)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </SellerTable>
      )}
      {(canSubmit || (snapshot !== undefined && enabled && maximum > 0n)) && (
        <form
          key={version}
          onSubmit={submit}
        >
          <Stack
            gap="sm"
            p="md"
          >
            <Select
              name="paymentMethodId"
              label={labels.paymentMethods}
              data={options.map(({ id, name }) => ({ value: id, label: name }))}
              disabled={write.pending}
              required
            />
            <TextInput
              name="amount"
              label={orderText.amount}
              pattern={moneyPattern}
              inputMode="decimal"
              onChange={() => setSnapshot((current) => current ?? balance)}
              error={invalid ? orderText.invalidAmount : undefined}
              disabled={write.pending}
              required
            />
            <Textarea
              name="note"
              label={labels.note}
              maxLength={2000}
              disabled={write.pending}
            />
            {stale && <Alert color="yellow">{copy.staleBalance}</Alert>}
            {review && (
              <Checkbox
                key={balance}
                name="reconciled"
                label={copy.reconcile}
                disabled={write.pending}
                required
              />
            )}
            <Group>
              <Button
                type="submit"
                loading={write.pending}
                disabled={!canSubmit}
              >
                {refund ? copy.recordRefund : copy.recordPayment}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Paper>
  );
}
