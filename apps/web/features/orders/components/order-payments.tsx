'use client';

import {
  Alert,
  Badge,
  Button,
  Group,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { money, SellerApiError } from '@/features/seller/api/client';
import type {
  Order,
  OrderPaymentSummary,
  PaymentMethod,
} from '@/features/seller/api/types';
import { SellerScrollArea } from '@/features/seller/components/seller-scroll-area';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { idPattern, minorAmount, moneyPattern, readField } from '../api';
import { useOrderRequest } from '../hooks/use-order-request';
import { orderLabels as orderText } from '../labels';

type PaymentInput = {
  paymentMethodId: string;
  amount: string;
  evidence: string;
  categoryId?: string;
};

export function OrderPayments({
  storeId,
  order,
  refresh,
}: {
  storeId: string;
  order: Order;
  refresh: () => Promise<unknown>;
}) {
  const summary = useStoreData<OrderPaymentSummary>(
    storeId,
    `/orders/${order.id}/payments`,
  );
  const methods = useStoreData<PaymentMethod[]>(
    storeId,
    '/orders/pos/payment-methods',
  );
  const refund = order.status === 'cancelled';
  const paymentStatus = summary.data?.paymentStatus ?? order.paymentStatus;
  const available = summary.data?.[refund ? 'paidAmount' : 'remainingAmount'];
  const canRecord =
    paymentStatus !== 'refunded' && (minorAmount(available ?? '') ?? 0n) > 0n;
  const methodOptions =
    methods.data?.filter(({ type }) => type !== 'cod') ?? [];
  const useKnownId =
    methods.error instanceof SellerApiError && methods.error.status === 403;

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
            {orderText.paymentTitle}
          </Title>
          <Badge variant="light">
            {orderText.paymentStatuses[paymentStatus]}
          </Badge>
        </Group>
        <ErrorNotice error={summary.error} />
        {summary.isPending && <Pending />}
        {summary.data && (
          <>
            <Group justify="space-between">
              <Text size="sm">{labels.received}</Text>
              <Text fw={650}>{money(summary.data.paidAmount)}</Text>
            </Group>
            {summary.data.remainingAmount !== null && (
              <Group justify="space-between">
                <Text size="sm">{orderText.outstanding}</Text>
                <Text fw={650}>{money(summary.data.remainingAmount)}</Text>
              </Group>
            )}
            {summary.data.payments.length === 0 ? (
              <Empty />
            ) : (
              <SellerScrollArea
                label={orderText.paymentHistory}
                maxHeight="min(19rem, 38dvh)"
              >
                {summary.data.payments.map((payment) => (
                  <Group
                    key={payment.id}
                    justify="space-between"
                    align="start"
                    py="xs"
                    className="border-t border-slate-200"
                  >
                    <Stack gap={2}>
                      <Text size="sm">
                        {methods.data?.find(
                          ({ id }) => id === payment.paymentMethodId,
                        )?.name ??
                          orderText.unknownMethod(payment.paymentMethodId)}
                      </Text>
                      <Text
                        size="xs"
                        c="dimmed"
                      >
                        {new Date(payment.paidAt).toLocaleString('vi-VN')}
                      </Text>
                      {payment.note && (
                        <Text
                          size="xs"
                          c="dimmed"
                          className="[overflow-wrap:anywhere]"
                        >
                          {payment.note.replace(
                            /^(?:Order payment |COD settlement for shipment [0-9]+ \| )[0-9a-f-]{36} \| /,
                            '',
                          )}
                        </Text>
                      )}
                    </Stack>
                    <Text
                      fw={600}
                      size="sm"
                    >
                      {money(payment.amount)}
                    </Text>
                  </Group>
                ))}
              </SellerScrollArea>
            )}
          </>
        )}
        {canRecord && (
          <>
            <ErrorNotice error={useKnownId ? null : methods.error} />
            {methods.isPending && <Pending />}
            {methods.isSuccess && methodOptions.length === 0 && (
              <Empty>{orderText.noMethods}</Empty>
            )}
            {(useKnownId || methodOptions.length > 0) && (
              <OrderPaymentForm
                key={`${order.id}-${refund}`}
                storeId={storeId}
                orderId={order.id}
                refund={refund}
                methods={methodOptions}
                maximum={available ?? '0'}
                refresh={async () => {
                  await refresh();
                }}
              />
            )}
          </>
        )}
      </Stack>
    </Paper>
  );
}

function OrderPaymentForm({
  storeId,
  orderId,
  refund,
  methods,
  maximum,
  refresh,
}: {
  storeId: string;
  orderId: string;
  refund: boolean;
  methods: PaymentMethod[];
  maximum: string;
  refresh: () => Promise<void>;
}) {
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState('');
  const [validation, setValidation] = useState('');
  const action = refund ? 'cancellation-refunds' : 'payments';
  const request = useOrderRequest<PaymentInput, unknown>(
    storeId,
    `/orders/${orderId}/${action}`,
    async () => {
      setVersion((value) => value + 1);
      setNotice(refund ? orderText.refundRecorded : orderText.paymentRecorded);
      await refresh();
    },
  );
  const locked = request.pending || request.uncertain;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    const data = new FormData(event.currentTarget);
    const amount = readField(data, 'amount');
    const units = minorAmount(amount);
    if (!units || units > (minorAmount(maximum) ?? 0n)) {
      setValidation(orderText.invalidAmount);
      return;
    }
    setValidation('');
    setNotice('');
    request.submit({
      paymentMethodId: readField(data, 'paymentMethodId'),
      evidence: readField(data, 'evidence'),
      amount,
      ...(refund
        ? { categoryId: readField(data, 'categoryId') || undefined }
        : {}),
    });
  }

  return (
    <form
      key={version}
      onSubmit={submit}
    >
      <Stack gap="sm">
        {refund && <Text size="sm">{orderText.refundHint}</Text>}
        {methods.length ? (
          <Select
            name="paymentMethodId"
            label={labels.paymentMethods}
            data={methods.map(({ id, name }) => ({ value: id, label: name }))}
            defaultValue={methods[0]?.id}
            disabled={locked}
            allowDeselect={false}
            required
          />
        ) : (
          <TextInput
            name="paymentMethodId"
            label={orderText.paymentMethodId}
            pattern={idPattern}
            inputMode="numeric"
            disabled={locked}
            required
          />
        )}
        <TextInput
          name="amount"
          label={orderText.amount}
          inputMode="decimal"
          pattern={moneyPattern}
          error={validation || undefined}
          disabled={locked}
          required
        />
        {refund && (
          <TextInput
            name="categoryId"
            label={orderText.refundCategory}
            inputMode="numeric"
            pattern={idPattern}
            disabled={locked}
          />
        )}
        <Textarea
          name="evidence"
          label={orderText.evidence}
          maxLength={2000}
          disabled={locked}
          required
        />
        <ErrorNotice error={request.error} />
        {notice && (
          <Alert
            color="teal"
            role="status"
          >
            {notice}
          </Alert>
        )}
        {request.uncertain ? (
          <>
            <Alert color="yellow">{orderText.uncertain}</Alert>
            <Button onClick={request.retry}>{orderText.retry}</Button>
          </>
        ) : (
          <Button
            type="submit"
            loading={request.pending}
          >
            {refund ? orderText.recordRefund : orderText.recordPayment}
          </Button>
        )}
      </Stack>
    </form>
  );
}
