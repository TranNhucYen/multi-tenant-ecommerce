'use client';

import {
  Alert,
  Button,
  Select,
  Stack,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent } from 'react';
import { SellerApiError } from '@/features/seller/api/client';
import type { PaymentMethod } from '@/features/seller/api/types';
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
import { idPattern, minorAmount, moneyPattern, readField } from '../api';
import { useOrderRequest } from '../hooks/use-order-request';
import { orderLabels as copy } from '../labels';

type MoneyInput = { amount: string; paymentMethodId: string; evidence: string };

export function OrderMoneyAction({
  storeId,
  endpoint,
  maximum,
  action,
  confirmation,
  refresh,
  available = true,
}: {
  storeId: string;
  endpoint: string;
  maximum: bigint;
  action: string;
  confirmation: string;
  refresh: () => Promise<unknown>;
  available?: boolean;
}) {
  const [version, setVersion] = useState(0);
  const [validation, setValidation] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const methods = useStoreData<PaymentMethod[]>(
    storeId,
    '/orders/pos/payment-methods',
  );
  const knownId =
    methods.error instanceof SellerApiError && methods.error.status === 403;
  const options = methods.data?.filter(({ type }) => type !== 'cod') ?? [];
  const client = useQueryClient();
  const request = useOrderRequest<MoneyInput, unknown>(
    storeId,
    endpoint,
    async () => {
      setVersion((current) => current + 1);
      setConfirmed(true);
      await Promise.all([
        refresh(),
        client.invalidateQueries({
          queryKey: storeQueryKey(storeId, '/orders/pos/payment-methods'),
        }),
      ]);
    },
    refresh,
  );
  const locked = request.pending || request.uncertain;
  const canSubmit = available && maximum > 0n;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !canSubmit) return;
    const data = new FormData(event.currentTarget);
    const amount = readField(data, 'amount');
    const units = minorAmount(amount);
    if (!units || units > maximum) {
      setValidation(copy.invalidAmount);
      return;
    }
    setValidation('');
    setConfirmed(false);
    request.submit({
      amount,
      paymentMethodId: readField(data, 'paymentMethodId'),
      evidence: readField(data, 'evidence'),
    });
  }

  return (
    <Stack gap="sm">
      {confirmed && (
        <Alert
          color="teal"
          role="status"
        >
          {confirmation}
        </Alert>
      )}
      <ErrorNotice error={request.error} />
      {request.uncertain && (
        <>
          <Alert color="yellow">{copy.uncertain}</Alert>
          <Button onClick={request.retry}>{copy.retry}</Button>
        </>
      )}
      {(canSubmit || request.pending) && (
        <>
          <ErrorNotice error={knownId ? null : methods.error} />
          {methods.isPending && <Pending />}
          {methods.isSuccess && !options.length && (
            <Empty>{copy.noMethods}</Empty>
          )}
          {(knownId || options.length > 0) && (
            <form
              key={version}
              onSubmit={submit}
            >
              <Stack gap="sm">
                {knownId ? (
                  <TextInput
                    name="paymentMethodId"
                    label={copy.paymentMethodId}
                    inputMode="numeric"
                    pattern={idPattern}
                    disabled={locked}
                    required
                  />
                ) : (
                  <Select
                    name="paymentMethodId"
                    label={labels.paymentMethods}
                    data={options.map(({ id, name }) => ({
                      value: id,
                      label: name,
                    }))}
                    defaultValue={options[0]?.id}
                    disabled={locked}
                    allowDeselect={false}
                    required
                  />
                )}
                <TextInput
                  name="amount"
                  label={copy.amount}
                  inputMode="decimal"
                  pattern={moneyPattern}
                  error={validation || undefined}
                  disabled={locked}
                  required
                />
                <Textarea
                  name="evidence"
                  label={copy.evidence}
                  maxLength={2000}
                  disabled={locked}
                  required
                />
                {!request.uncertain && (
                  <Button
                    type="submit"
                    loading={request.pending}
                  >
                    {action}
                  </Button>
                )}
              </Stack>
            </form>
          )}
        </>
      )}
    </Stack>
  );
}
