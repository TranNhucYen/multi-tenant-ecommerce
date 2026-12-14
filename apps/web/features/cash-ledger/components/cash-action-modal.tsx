'use client';

import {
  Alert,
  Button,
  Group,
  Modal,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import Link from 'next/link';
import { useState, type SubmitEvent } from 'react';
import { minorAmount, moneyPattern, readField } from '@/features/orders/api';
import { useOrderRequest } from '@/features/orders/hooks/use-order-request';
import { orderLabels } from '@/features/orders/labels';
import { storePage } from '@/features/seller/api/client';
import { ErrorNotice } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useCashLedgerRefresh } from '../hooks/use-cash-ledger-refresh';
import { cashLedgerLabels as copy } from '../labels';
import type { CashBalance, CashCategory, CashType } from '../types';

export type CashAction = CashType | 'transfer';

type RecordInput = {
  type: CashType;
  paymentMethodId: string;
  categoryId: string;
  amount: string;
  note: string;
};

type TransferInput = {
  fromPaymentMethodId: string;
  toPaymentMethodId: string;
  amount: string;
  note: string;
};

const titles = {
  receipt: copy.addReceipt,
  payment: copy.addPayment,
  transfer: copy.addTransfer,
};

export function CashActionModal({
  storeId,
  action,
  balances,
  categories,
  onClose,
  onSuccess,
}: {
  storeId: string;
  action: CashAction;
  balances: CashBalance[];
  categories: CashCategory[];
  onClose: () => void;
  onSuccess: (notice: string) => void;
}) {
  const transfer = action === 'transfer';
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [validation, setValidation] = useState('');
  const refresh = useCashLedgerRefresh(storeId);
  const request = useOrderRequest<RecordInput | TransferInput, unknown>(
    storeId,
    transfer ? '/cash-ledger/transfers' : '/cash-ledger/entries',
    async () => {
      await refresh();
      onSuccess(transfer ? copy.transferSaved : copy.entrySaved);
    },
    refresh,
  );
  const methods = balances
    .filter(({ isActive }) => isActive)
    .map(({ paymentMethodId, name }) => ({
      value: paymentMethodId,
      label: name,
    }));
  const locked = request.pending || request.uncertain;
  const enoughMethods = methods.length >= (transfer ? 2 : 1);
  const ready = enoughMethods && (transfer || categories.length > 0);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !ready) return;
    const fields = new FormData(event.currentTarget);
    const amount = readField(fields, 'amount');
    if (!minorAmount(amount)) {
      setValidation(orderLabels.invalidAmount);
      return;
    }
    const note = readField(fields, 'note');
    if (!note) {
      setValidation(copy.noteRequired);
      return;
    }
    setValidation('');
    if (transfer) {
      if (!from || !to || from === to) {
        setValidation(copy.distinctMethods);
        return;
      }
      request.submit({
        fromPaymentMethodId: from,
        toPaymentMethodId: to,
        amount,
        note,
      });
    } else {
      request.submit({
        type: action,
        paymentMethodId: readField(fields, 'paymentMethodId'),
        categoryId: readField(fields, 'categoryId'),
        amount,
        note,
      });
    }
  }

  return (
    <Modal
      opened
      onClose={() => {
        if (!locked) onClose();
      }}
      title={titles[action]}
      closeOnClickOutside={!locked}
      closeOnEscape={!locked}
      withCloseButton={!locked}
      closeButtonProps={{ 'aria-label': copy.close }}
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          {!enoughMethods && (
            <Text size="sm">
              {transfer
                ? copy.transferMethodsRequired
                : copy.activeMethodsRequired}
            </Text>
          )}
          {!transfer && !categories.length && (
            <Button
              component={Link}
              href={storePage(storeId, 'cash-ledger/categories')}
              variant="light"
              w="fit-content"
            >
              {copy.addCategory}
            </Button>
          )}
          {transfer ? (
            <>
              <Select
                label={copy.fromMethod}
                data={methods}
                value={from}
                onChange={(value) => {
                  setFrom(value);
                  if (value === to) setTo(null);
                }}
                disabled={locked || !enoughMethods}
                allowDeselect={false}
                required
              />
              <Select
                label={copy.toMethod}
                data={methods.filter(({ value }) => value !== from)}
                value={to}
                onChange={setTo}
                disabled={locked || !enoughMethods || !from}
                allowDeselect={false}
                required
              />
            </>
          ) : (
            <>
              <Select
                name="paymentMethodId"
                label={labels.paymentMethods}
                data={methods}
                disabled={locked || !enoughMethods}
                allowDeselect={false}
                required
              />
              <Select
                name="categoryId"
                label={copy.category}
                data={categories.map(({ id, name }) => ({
                  value: id,
                  label: name,
                }))}
                disabled={locked || !categories.length}
                searchable
                allowDeselect={false}
                required
              />
            </>
          )}
          <TextInput
            name="amount"
            label={orderLabels.amount}
            inputMode="decimal"
            pattern={moneyPattern}
            disabled={locked || !ready}
            required
          />
          <Textarea
            name="note"
            label={labels.note}
            maxLength={2000}
            disabled={locked || !ready}
            required
          />
          {validation && (
            <Alert
              color="red"
              role="alert"
            >
              {validation}
            </Alert>
          )}
          <ErrorNotice error={request.error} />
          {request.uncertain && (
            <Alert color="yellow">{orderLabels.uncertain}</Alert>
          )}
          <Group justify="end">
            <Button
              variant="default"
              disabled={locked}
              onClick={onClose}
            >
              {labels.cancel}
            </Button>
            {request.uncertain ? (
              <Button onClick={request.retry}>{orderLabels.retry}</Button>
            ) : (
              <Button
                type="submit"
                disabled={!ready}
                loading={request.pending}
              >
                {titles[action]}
              </Button>
            )}
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
