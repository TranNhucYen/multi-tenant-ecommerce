'use client';

import {
  Alert,
  Button,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
} from '@mantine/core';
import { useState, useSyncExternalStore, type SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import { orderLabels } from '@/features/orders/labels';
import { money } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { reportLabels as copy } from '../labels';
import type { StoreReport } from '../types';

const reportTabs = [
  { value: 'sales', label: copy.sales },
  { value: 'cash', label: copy.cash },
  { value: 'payables', label: copy.payables },
];

function subscribeToWindowFocus(notify: () => void) {
  window.addEventListener('focus', notify);
  return () => window.removeEventListener('focus', notify);
}

function localDate() {
  const date = new Date();
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 10);
}

function dateQuery(from: string, to: string) {
  const start = new Date(from + 'T00:00:00');
  const end = new Date(to + 'T00:00:00');
  end.setDate(end.getDate() + 1);
  if (!(start < end)) return null;
  return (
    '?' +
    new URLSearchParams({ from: start.toISOString(), to: end.toISOString() })
  );
}

export function ReportsScreen({ storeId }: { storeId: string }) {
  const today = useSyncExternalStore(
    subscribeToWindowFocus,
    localDate,
    () => null,
  );
  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.title} />
      {today ? (
        <ReportTabs
          storeId={storeId}
          today={today}
        />
      ) : (
        <Pending />
      )}
    </Stack>
  );
}

function ReportTabs({ storeId, today }: { storeId: string; today: string }) {
  const [tab, setTab] = useState<string | null>('sales');
  const [range, setRange] = useState(() => ({
    from: today.slice(0, 8) + '01',
    to: today,
  }));
  const [invalid, setInvalid] = useState(false);
  const report = useStoreData<StoreReport>(
    storeId,
    '/reports',
    dateQuery(range.from, range.to) ?? '',
  );

  function applyRange(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const from = readField(fields, 'from');
    const to = readField(fields, 'to');
    const valid = from <= to && Boolean(dateQuery(from, to));
    setInvalid(!valid);
    if (valid) setRange({ from, to });
  }

  return (
    <Tabs
      value={tab}
      onChange={setTab}
    >
      <Stack gap="md">
        <Tabs.List>
          {reportTabs.map(({ value, label }) => (
            <Tabs.Tab
              key={value}
              value={value}
            >
              {label}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {tab !== 'payables' && (
          <form onSubmit={applyRange}>
            <Stack gap="xs">
              <Group align="end">
                <TextInput
                  type="date"
                  name="from"
                  label={copy.from}
                  defaultValue={range.from}
                  required
                />
                <TextInput
                  type="date"
                  name="to"
                  label={copy.to}
                  defaultValue={range.to}
                  required
                />
                <Button
                  type="submit"
                  variant="light"
                  loading={report.isFetching}
                >
                  {copy.update}
                </Button>
              </Group>
              <Text
                size="xs"
                c="dimmed"
              >
                {copy.dateHint}
              </Text>
              {invalid && (
                <Alert
                  color="red"
                  role="alert"
                >
                  {copy.invalidRange}
                </Alert>
              )}
            </Stack>
          </form>
        )}
        <ErrorNotice error={report.error} />
        {report.isPending && <Pending />}
        {report.data && (
          <>
            <Tabs.Panel value="sales">
              <SalesReport report={report.data} />
            </Tabs.Panel>
            <Tabs.Panel value="cash">
              <CashReport report={report.data} />
            </Tabs.Panel>
            <Tabs.Panel value="payables">
              <PayablesReport report={report.data} />
            </Tabs.Panel>
          </>
        )}
      </Stack>
    </Tabs>
  );
}

function Summary({ stats }: { stats: [string, string][] }) {
  return (
    <SimpleGrid
      cols={{ base: 1, xs: 2, lg: 4 }}
      spacing="sm"
    >
      {stats.map(([label, value]) => (
        <Paper
          key={label}
          withBorder
          p="md"
        >
          <Text
            size="sm"
            c="dimmed"
          >
            {label}
          </Text>
          <Text
            fw={700}
            size="xl"
            className="tabular-nums [overflow-wrap:anywhere]"
          >
            {value}
          </Text>
        </Paper>
      ))}
    </SimpleGrid>
  );
}

function SalesReport({
  report: { sales, currencyCode },
}: {
  report: StoreReport;
}) {
  return (
    <Stack gap="sm">
      <Text
        size="sm"
        c="dimmed"
      >
        {copy.salesHint}
      </Text>
      <Summary
        stats={[
          [copy.orderCount, money(sales.orderCount)],
          [copy.revenue, money(sales.revenue) + ' ' + currencyCode],
          [copy.cost, money(sales.cost) + ' ' + currencyCode],
          [copy.grossProfit, money(sales.grossProfit) + ' ' + currencyCode],
        ]}
      />
      {!sales.channels.length ? (
        <Empty>{copy.noSales}</Empty>
      ) : (
        <Paper withBorder>
          <SellerTable minWidth={610}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{copy.channel}</Table.Th>
                <Table.Th ta="right">{copy.orderCount}</Table.Th>
                <Table.Th ta="right">{copy.revenue}</Table.Th>
                <Table.Th ta="right">{copy.cost}</Table.Th>
                <Table.Th ta="right">{copy.grossProfit}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {sales.channels.map((row) => (
                <Table.Tr key={row.channel}>
                  <Table.Td>{orderLabels.channels[row.channel]}</Table.Td>
                  <Table.Td ta="right">{money(row.orderCount)}</Table.Td>
                  <Table.Td ta="right">{money(row.revenue)}</Table.Td>
                  <Table.Td ta="right">{money(row.cost)}</Table.Td>
                  <Table.Td ta="right">{money(row.grossProfit)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </SellerTable>
        </Paper>
      )}
    </Stack>
  );
}

function CashReport({
  report: { cash, currencyCode },
}: {
  report: StoreReport;
}) {
  return (
    <Stack gap="sm">
      <Text
        size="sm"
        c="dimmed"
      >
        {copy.cashHint}
      </Text>
      <Summary
        stats={[
          [copy.receipts, money(cash.receipts) + ' ' + currencyCode],
          [copy.payments, money(cash.payments) + ' ' + currencyCode],
          [copy.net, money(cash.net) + ' ' + currencyCode],
        ]}
      />
      {!cash.categories.length ? (
        <Empty>{copy.noCash}</Empty>
      ) : (
        <Paper withBorder>
          <SellerTable minWidth={540}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{copy.category}</Table.Th>
                <Table.Th ta="right">{copy.receipts}</Table.Th>
                <Table.Th ta="right">{copy.payments}</Table.Th>
                <Table.Th ta="right">{copy.net}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {cash.categories.map((row) => (
                <Table.Tr
                  key={row.categoryId ?? row.referenceType ?? 'uncategorized'}
                >
                  <Table.Td>
                    {row.category ??
                      (row.referenceType
                        ? copy.cashSources[row.referenceType]
                        : copy.uncategorized)}
                  </Table.Td>
                  <Table.Td ta="right">{money(row.receipts)}</Table.Td>
                  <Table.Td ta="right">{money(row.payments)}</Table.Td>
                  <Table.Td ta="right">{money(row.net)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </SellerTable>
        </Paper>
      )}
    </Stack>
  );
}

function PayablesReport({
  report: { payables, currencyCode },
}: {
  report: StoreReport;
}) {
  return (
    <Stack gap="sm">
      <Text
        size="sm"
        c="dimmed"
      >
        {copy.payableHint}
      </Text>
      <Summary
        stats={[
          [copy.outstanding, money(payables.outstanding) + ' ' + currencyCode],
          [copy.invoiceCount, money(payables.invoiceCount)],
        ]}
      />
      {!payables.suppliers.length ? (
        <Empty>{copy.noPayables}</Empty>
      ) : (
        <Paper withBorder>
          <SellerTable minWidth={630}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>{copy.supplier}</Table.Th>
                <Table.Th ta="right">{copy.invoiceCount}</Table.Th>
                <Table.Th ta="right">{copy.invoiced}</Table.Th>
                <Table.Th ta="right">{copy.paid}</Table.Th>
                <Table.Th ta="right">{copy.outstanding}</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {payables.suppliers.map((row) => (
                <Table.Tr key={row.supplierId}>
                  <Table.Td>{row.supplier}</Table.Td>
                  <Table.Td ta="right">{money(row.invoiceCount)}</Table.Td>
                  <Table.Td ta="right">{money(row.invoiced)}</Table.Td>
                  <Table.Td ta="right">{money(row.paid)}</Table.Td>
                  <Table.Td ta="right">{money(row.outstanding)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </SellerTable>
        </Paper>
      )}
    </Stack>
  );
}
