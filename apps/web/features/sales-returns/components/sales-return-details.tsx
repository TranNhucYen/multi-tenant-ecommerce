'use client';

import {
  Badge,
  Button,
  Checkbox,
  Group,
  Stack,
  Text,
  Textarea,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { minorAmount, readField } from '@/features/orders/api';
import { OrderMoneyAction } from '@/features/orders/components/order-money-action';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { orderLabels } from '@/features/orders/labels';
import { money } from '@/features/seller/api/client';
import type { OrderDetail, PaymentMethod } from '@/features/seller/api/types';
import { ErrorNotice, Pending } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { salesReturnLabels as copy } from '../labels';
import type { SalesReturnDetail } from '../types';

export function SalesReturnDetails({
  storeId,
  endpoint,
  order,
  canRefundShipping,
  refresh,
}: {
  storeId: string;
  endpoint: string;
  order: OrderDetail;
  canRefundShipping: boolean;
  refresh: () => Promise<unknown>;
}) {
  const detail = useStoreData<SalesReturnDetail>(storeId, endpoint);
  const methods = useStoreData<PaymentMethod[]>(
    storeId,
    '/orders/pos/payment-methods',
  );
  const document = detail.data;
  const [action, setAction] = useState<'complete' | 'cancel' | null>(null);
  const [shipping, setShipping] = useState(false);
  const [notice, setNotice] = useState('');
  const complete = useDocumentWrite(
    storeId,
    `${endpoint}/complete`,
    'POST',
    refresh,
    () => {
      setAction(null);
      setNotice(copy.completed);
    },
  );
  const cancel = useDocumentWrite(
    storeId,
    `${endpoint}/cancel`,
    'POST',
    refresh,
    () => {
      setAction(null);
      setNotice(copy.cancelled);
    },
  );
  const pending = complete.pending || cancel.pending;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || document?.status !== 'draft') return;
    if (action === 'cancel') cancel.submit({});
    if (action === 'complete') {
      const data = new FormData(event.currentTarget);
      complete.submit({
        shippingRefundReason: shipping
          ? readField(data, 'shippingRefundReason')
          : undefined,
      });
    }
  }

  return (
    <Stack
      gap="sm"
      pt="xs"
    >
      <ErrorNotice error={detail.error} />
      {detail.isPending && <Pending />}
      {notice && (
        <Text
          c="teal"
          role="status"
        >
          {notice}
        </Text>
      )}
      {document && (
        <>
          {document.reason && (
            <Text
              size="sm"
              style={{ whiteSpace: 'pre-wrap' }}
            >
              {document.reason}
            </Text>
          )}
          {document.items.map((line) => {
            const item = order.orderItems.find(
              ({ id }) => id === line.orderItemId,
            );
            return (
              <Group
                key={line.id}
                justify="space-between"
              >
                <Text size="sm">
                  {item
                    ? `${item.productName} · ${item.sku}`
                    : `#${line.orderItemId}`}{' '}
                  · {line.quantity} {item?.unitName}
                </Text>
                {line.restock && <Badge variant="light">{copy.restock}</Badge>}
              </Group>
            );
          })}
          {document.status === 'draft' && !action && (
            <Group>
              <Button
                variant="light"
                onClick={() => {
                  setShipping(false);
                  setAction('complete');
                }}
              >
                {copy.complete}
              </Button>
              <Button
                color="red"
                variant="subtle"
                onClick={() => setAction('cancel')}
              >
                {copy.cancel}
              </Button>
            </Group>
          )}
          {document.status === 'draft' && action && (
            <form
              key={action}
              onSubmit={submit}
            >
              <Stack gap="xs">
                {action === 'complete' && canRefundShipping && (
                  <>
                    <Checkbox
                      label={copy.shippingRefund}
                      description={copy.shippingHelp}
                      checked={shipping}
                      onChange={(event) =>
                        setShipping(event.currentTarget.checked)
                      }
                      disabled={pending}
                    />
                    {shipping && (
                      <Textarea
                        name="shippingRefundReason"
                        label={copy.shippingReason}
                        maxLength={2000}
                        disabled={pending}
                        required
                      />
                    )}
                  </>
                )}
                <Checkbox
                  label={
                    action === 'complete'
                      ? copy.completeConfirm
                      : copy.cancelConfirm
                  }
                  disabled={pending}
                  required
                />
                <Group>
                  <Button
                    type="submit"
                    color={action === 'cancel' ? 'red' : undefined}
                    loading={pending}
                  >
                    {action === 'complete' ? copy.complete : copy.cancel}
                  </Button>
                  <Button
                    variant="subtle"
                    onClick={() => setAction(null)}
                    disabled={pending}
                  >
                    {labels.back}
                  </Button>
                </Group>
              </Stack>
            </form>
          )}
          <WriteReview
            error={action === 'cancel' ? cancel.error : complete.error}
            uncertain={
              action === 'cancel' ? cancel.uncertain : complete.uncertain
            }
          />
          {document.status === 'completed' && (
            <>
              {document.refunds.length > 0 && (
                <Stack gap="xs">
                  <Text
                    fw={650}
                    size="sm"
                  >
                    {copy.history}
                  </Text>
                  {document.refunds.map((refund) => (
                    <Stack
                      key={refund.id}
                      gap={2}
                      pl="xs"
                      className="border-l border-slate-200"
                    >
                      <Group justify="space-between">
                        <Text size="sm">
                          {methods.data?.find(
                            ({ id }) => id === refund.paymentMethodId,
                          )?.name ??
                            orderLabels.unknownMethod(refund.paymentMethodId)}
                        </Text>
                        <Text
                          size="sm"
                          fw={600}
                        >
                          {money(refund.amount)}
                        </Text>
                      </Group>
                      <Text
                        size="xs"
                        c="dimmed"
                      >
                        {new Date(refund.occurredAt).toLocaleString('vi-VN')}
                      </Text>
                      {refund.note && (
                        <Text
                          size="sm"
                          className="[overflow-wrap:anywhere]"
                        >
                          {refund.note.replace(
                            /^Sales return refund [0-9a-f-]{36} \| /,
                            '',
                          )}
                        </Text>
                      )}
                    </Stack>
                  ))}
                </Stack>
              )}
              <OrderMoneyAction
                storeId={storeId}
                endpoint={`${endpoint}/refunds`}
                maximum={minorAmount(document.remainingRefundAmount) ?? 0n}
                action={copy.recordRefund}
                confirmation={copy.refundRecorded}
                refresh={refresh}
                available={order.paymentStatus !== 'refunded'}
              />
            </>
          )}
        </>
      )}
    </Stack>
  );
}
