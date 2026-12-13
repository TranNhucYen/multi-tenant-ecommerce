'use client';

import { Badge, Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { useMutation } from '@tanstack/react-query';
import { money, sellerApi, storePath } from '@/features/seller/api/client';
import type { OrderDetail } from '@/features/seller/api/types';
import { ErrorNotice } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { orderLabels as orderText } from '../labels';

export function OrderInvoice({
  storeId,
  order,
  refresh,
}: {
  storeId: string;
  order: OrderDetail;
  refresh: () => Promise<unknown>;
}) {
  const invoice = order.salesInvoices[0];
  const change = useMutation({
    mutationFn: (action: 'issue' | 'void') =>
      sellerApi(
        storePath(
          storeId,
          `/orders/${order.id}/invoice${action === 'void' ? '/void' : ''}`,
        ),
        'POST',
      ),
    onSettled: refresh,
  });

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
          {orderText.invoice}
        </Title>
        {invoice ? (
          <>
            <Group justify="space-between">
              <Text
                fw={650}
                className="[overflow-wrap:anywhere]"
              >
                {invoice.code}
              </Text>
              <Badge
                variant="light"
                color={invoice.status === 'voided' ? 'gray' : 'teal'}
              >
                {orderText.invoiceStatuses[invoice.status]}
              </Badge>
            </Group>
            <Text size="sm">{invoice.sellerName}</Text>
            {invoice.sellerAddress && (
              <Text size="sm">{invoice.sellerAddress}</Text>
            )}
            {invoice.sellerPhone && (
              <Text size="sm">{invoice.sellerPhone}</Text>
            )}
            {invoice.sellerTaxCode && (
              <Text size="sm">
                {labels.taxCode} {invoice.sellerTaxCode}
              </Text>
            )}
            <Text size="sm">
              {new Date(invoice.issuedAt).toLocaleString('vi-VN')}
            </Text>
            <Text fw={600}>
              {labels.total} {money(invoice.totalAmount)}
            </Text>
            {invoice.status === 'issued' && (
              <Button
                color="red"
                variant="light"
                loading={change.isPending}
                onClick={() => {
                  if (window.confirm(orderText.confirmVoid))
                    change.mutate('void');
                }}
              >
                {orderText.voidInvoice}
              </Button>
            )}
          </>
        ) : (
          <>
            <Text
              size="sm"
              c="dimmed"
            >
              {orderText.noInvoice}
            </Text>
            {order.status !== 'cancelled' && (
              <Button
                variant="light"
                loading={change.isPending}
                onClick={() => change.mutate('issue')}
              >
                {orderText.issueInvoice}
              </Button>
            )}
          </>
        )}
        <ErrorNotice error={change.error} />
      </Stack>
    </Paper>
  );
}
