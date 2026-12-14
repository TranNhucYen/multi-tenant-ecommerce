'use client';

import {
  Anchor,
  Badge,
  Button,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SubmitEvent } from 'react';
import { useWarehouseRefresh } from '@/features/inventory/hooks/use-warehouse-refresh';
import { inventoryLabels } from '@/features/inventory/labels';
import { minorAmount, moneyPattern, readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { DocumentCodeField } from '@/features/seller/components/document-code-field';
import { useDocumentCode } from '@/features/seller/hooks/use-document-code';
import { orderLabels as orderText } from '@/features/orders/labels';
import { money, storePage } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { purchasingLabels as copy } from '../labels';
import type {
  PurchaseCashEntry,
  PurchaseInvoice,
  PurchaseOrder,
} from '../types';
import { PurchaseSettlement } from './purchase-settlement';

export function PurchaseInvoiceList({
  storeId,
  order,
}: {
  storeId: string;
  order: PurchaseOrder;
}) {
  const invoices = useStoreData<PurchaseInvoice[]>(
    storeId,
    `/purchase-invoices/by-order/${order.id}`,
  );
  const [creating, setCreating] = useState(false);
  const canCreate = order.status === 'ordered' || order.status === 'received';

  return (
    <Paper withBorder>
      <Stack p="md" gap="sm">
        <Group justify="space-between">
          <Title order={2} size="h4">
            {copy.invoices}
          </Title>
          {canCreate && !creating && (
            <Button variant="light" onClick={() => setCreating(true)}>
              {copy.newInvoice}
            </Button>
          )}
        </Group>
        <ErrorNotice error={invoices.error} />
        {invoices.isPending && <Pending />}
        {invoices.data?.length === 0 && <Empty />}
        {creating && (
          <NewInvoice
            storeId={storeId}
            orderId={order.id}
            eligible={canCreate}
            close={() => setCreating(false)}
          />
        )}
      </Stack>
      {Boolean(invoices.data?.length) && (
        <SellerTable minWidth={600}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>{copy.invoiceCode}</Table.Th>
              <Table.Th>{inventoryLabels.status}</Table.Th>
              <Table.Th>{copy.issuedAt}</Table.Th>
              <Table.Th ta="right">{labels.total}</Table.Th>
              <Table.Th ta="right">{copy.payable}</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {invoices.data?.map((invoice) => (
              <Table.Tr key={invoice.id}>
                <Table.Td>
                  <Anchor
                    component={Link}
                    href={storePage(storeId, `purchase-invoices/${invoice.id}`)}
                    underline="always"
                  >
                    {invoice.code}
                  </Anchor>
                </Table.Td>
                <Table.Td>
                  <Badge variant="light">
                    {copy.invoiceStatuses[invoice.status]}
                  </Badge>
                </Table.Td>
                <Table.Td>
                  {new Date(invoice.issuedAt).toLocaleString('vi-VN')}
                </Table.Td>
                <Table.Td ta="right">{money(invoice.totalAmount)}</Table.Td>
                <Table.Td ta="right">
                  {money(invoice.outstandingAmount)}
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </SellerTable>
      )}
    </Paper>
  );
}

function NewInvoice({
  storeId,
  orderId,
  eligible,
  close,
}: {
  storeId: string;
  orderId: string;
  eligible: boolean;
  close: () => void;
}) {
  const router = useRouter();
  const refresh = useWarehouseRefresh(storeId, '/purchase-invoices');
  const documentCode = useDocumentCode(storeId, '/purchase-invoices');
  const [invalid, setInvalid] = useState(false);
  const write = useDocumentWrite<PurchaseInvoice>(
    storeId,
    '/purchase-invoices',
    'POST',
    refresh,
    (invoice) =>
      router.push(storePage(storeId, `purchase-invoices/${invoice.id}`)),
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eligible || write.pending || !documentCode.data) return;
    const data = new FormData(event.currentTarget);
    const totalAmount = readField(data, 'totalAmount');
    const amount = minorAmount(totalAmount);
    setInvalid(!amount);
    if (!amount) return;
    const issuedAt = readField(data, 'issuedAt');
    write.submit({
      purchaseOrderId: orderId,
      codeReservation: documentCode.data.reservation,
      supplierInvoiceNo: readField(data, 'supplierInvoiceNo') || undefined,
      totalAmount,
      issuedAt: issuedAt ? new Date(issuedAt).toISOString() : undefined,
    });
  }

  return (
    <form onSubmit={submit}>
      <Stack gap="sm">
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <DocumentCodeField
            label={copy.invoiceCode}
            documentCode={documentCode}
          />
          <TextInput
            name="supplierInvoiceNo"
            label={copy.supplierInvoice}
            maxLength={100}
            disabled={write.pending}
          />
          <TextInput
            name="totalAmount"
            label={copy.invoiceAmount}
            inputMode="decimal"
            pattern={moneyPattern}
            error={invalid ? orderText.invalidAmount : undefined}
            disabled={write.pending}
            required
          />
          <TextInput
            name="issuedAt"
            label={copy.issuedAt}
            type="datetime-local"
            disabled={write.pending}
          />
        </SimpleGrid>
        <WriteReview
          error={write.error}
          uncertain={write.uncertain}
          confirmMissingDocument
        />
        <Group>
          <Button
            type="submit"
            disabled={!eligible || !documentCode.data}
            loading={write.pending}
          >
            {copy.newInvoice}
          </Button>
          <Button variant="subtle" disabled={write.pending} onClick={close}>
            {labels.cancel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

export function PurchaseInvoiceDetail({
  storeId,
  invoiceId,
}: {
  storeId: string;
  invoiceId: string;
}) {
  const endpoint = `/purchase-invoices/${invoiceId}`;
  const invoice = useStoreData<PurchaseInvoice>(storeId, endpoint);
  const entries = useStoreData<PurchaseCashEntry[]>(
    storeId,
    endpoint + '/payments',
  );
  const refresh = useWarehouseRefresh(storeId, '/purchase-invoices');
  const record = invoice.data;

  return (
    <Stack gap="md">
      <SellerPageHeader title={record?.code ?? copy.invoices}>
        <Button
          component={Link}
          href={storePage(
            storeId,
            record
              ? `purchase-orders/${record.purchaseOrderId}`
              : 'purchase-orders',
          )}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      <ErrorNotice error={invoice.error} />
      <ErrorNotice error={entries.error} />
      {(invoice.isPending || entries.isPending) && <Pending />}
      {record && (
        <>
          <Paper withBorder p="md">
            <Stack gap="sm">
              <Group>
                <Badge variant="light">
                  {copy.invoiceStatuses[record.status]}
                </Badge>
                <Text size="sm">
                  {copy.issuedAt} ·{' '}
                  {new Date(record.issuedAt).toLocaleString('vi-VN')}
                </Text>
                {record.supplierInvoiceNo && (
                  <Text size="sm">
                    {copy.supplierInvoice} · {record.supplierInvoiceNo}
                  </Text>
                )}
              </Group>
              <Group gap="lg">
                <Text>
                  {labels.total} · {money(record.totalAmount)}
                </Text>
                <Text>
                  {copy.paid} · {money(record.paidAmount)}
                </Text>
                <Text fw={700}>
                  {copy.payable} · {money(record.outstandingAmount)}
                </Text>
              </Group>
            </Stack>
          </Paper>
          <PurchaseSettlement
            storeId={storeId}
            endpoint={endpoint + '/payments'}
            history={entries.data}
            balance={record.paidAmount}
            maximum={minorAmount(record.outstandingAmount) ?? 0n}
            enabled={
              invoice.isSuccess &&
              entries.isSuccess &&
              (record.status === 'unpaid' || record.status === 'partial')
            }
            refresh={refresh}
          />
        </>
      )}
    </Stack>
  );
}
