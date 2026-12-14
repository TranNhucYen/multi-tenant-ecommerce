'use client';

import {
  Anchor,
  Badge,
  Button,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import Link from 'next/link';
import { useState } from 'react';
import { money, SellerApiError, storePage } from '@/features/seller/api/client';
import {
  CursorNavigation,
  useCursor,
} from '@/features/seller/components/cursor-navigation';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { cashEntrySource, canReverseCashEntry } from '../entry-source';
import { cashLedgerLabels as copy } from '../labels';
import type {
  CashBalance,
  CashCategory,
  CashEntry,
  CashLedgerPage,
} from '../types';
import { CashActionModal, type CashAction } from './cash-action-modal';
import { ReverseCashModal } from './reverse-cash-modal';

type Filters = { paymentMethodId?: string; categoryId?: string; type?: string };

export function CashLedgerScreen({ storeId }: { storeId: string }) {
  const [filters, setFilters] = useState<Filters>({});
  const [action, setAction] = useState<CashAction>();
  const [reversing, setReversing] = useState<CashEntry>();
  const [notice, setNotice] = useState('');
  const [reversed, setReversed] = useState<string[]>([]);
  const cursor = useCursor();
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
  }
  if (cursor.before) params.set('beforeId', cursor.before);

  const balances = useStoreData<CashBalance[]>(
    storeId,
    '/cash-ledger/balances',
  );
  const categories = useStoreData<CashCategory[]>(
    storeId,
    '/cash-ledger/categories',
  );
  const page = useStoreData<CashLedgerPage>(
    storeId,
    '/cash-ledger',
    params.size ? '?' + params : '',
  );
  const methodNames = new Map(
    balances.data?.map(({ paymentMethodId, name }) => [paymentMethodId, name]),
  );
  const categoryNames = new Map(
    categories.data?.map(({ id, name }) => [id, name]),
  );
  const entries = page.data?.entries.map((entry) => ({
    ...entry,
    source: cashEntrySource(entry),
  }));
  const entryIds = new Set(entries?.map(({ id }) => id));
  const reversedIds = new Set(reversed);
  for (const { source } of entries ?? []) {
    if (source.originalId) reversedIds.add(source.originalId);
  }
  const denied =
    balances.error instanceof SellerApiError && balances.error.status === 403;

  function filter(field: keyof Filters, value: string | null) {
    setFilters((current) => ({ ...current, [field]: value ?? undefined }));
    cursor.reset();
  }
  function showLatest(message: string) {
    setNotice(message);
    setFilters({});
    cursor.reset();
  }
  function openAction(value: CashAction) {
    setNotice('');
    setAction(value);
  }

  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.title}>
        {!denied && (
          <Button
            component={Link}
            href={storePage(storeId, 'cash-ledger/categories')}
            variant="default"
          >
            {copy.categories}
          </Button>
        )}
      </SellerPageHeader>
      <ErrorNotice error={balances.error} />
      {notice && (
        <Text
          c="teal"
          fw={600}
          role="status"
        >
          {notice}
        </Text>
      )}
      {!denied && (
        <>
          {balances.isPending && <Pending />}
          {balances.data && (
            <Stack gap="sm">
              <Group
                justify="space-between"
                align="center"
              >
                <Title
                  order={2}
                  fz="lg"
                >
                  {copy.balances}
                </Title>
                <Group gap="xs">
                  <Button
                    variant="light"
                    onClick={() => openAction('receipt')}
                  >
                    {copy.addReceipt}
                  </Button>
                  <Button
                    variant="light"
                    onClick={() => openAction('payment')}
                  >
                    {copy.addPayment}
                  </Button>
                  <Button
                    variant="light"
                    onClick={() => openAction('transfer')}
                  >
                    {copy.addTransfer}
                  </Button>
                </Group>
              </Group>
              {balances.data.length ? (
                <SimpleGrid
                  cols={{ base: 1, sm: 2, xl: 3 }}
                  spacing="sm"
                >
                  {balances.data.map((balance) => (
                    <BalanceCard
                      key={balance.paymentMethodId}
                      balance={balance}
                    />
                  ))}
                </SimpleGrid>
              ) : (
                <Empty>{copy.noMethods}</Empty>
              )}
            </Stack>
          )}
          <Paper withBorder>
            <Stack
              gap="sm"
              p="md"
            >
              <Group justify="space-between">
                <Title
                  order={2}
                  fz="lg"
                >
                  {copy.history}
                </Title>
                {Object.values(filters).some(Boolean) && (
                  <Button
                    variant="subtle"
                    onClick={() => {
                      setFilters({});
                      cursor.reset();
                    }}
                  >
                    {copy.clearFilters}
                  </Button>
                )}
              </Group>
              <SimpleGrid
                cols={{ base: 1, sm: 3 }}
                spacing="sm"
              >
                <Select
                  label={labels.paymentMethods}
                  placeholder={copy.allMethods}
                  data={
                    balances.data?.map(({ paymentMethodId, name }) => ({
                      value: paymentMethodId,
                      label: name,
                    })) ?? []
                  }
                  value={filters.paymentMethodId ?? null}
                  onChange={(value) => filter('paymentMethodId', value)}
                  disabled={!balances.data}
                  clearable
                />
                <Select
                  label={copy.category}
                  placeholder={copy.allCategories}
                  data={
                    categories.data?.map(({ id, name }) => ({
                      value: id,
                      label: name,
                    })) ?? []
                  }
                  value={filters.categoryId ?? null}
                  onChange={(value) => filter('categoryId', value)}
                  disabled={!categories.data}
                  searchable
                  clearable
                />
                <Select
                  label={copy.entryType}
                  placeholder={copy.allTypes}
                  data={Object.entries(copy.types).map(([value, label]) => ({
                    value,
                    label,
                  }))}
                  value={filters.type ?? null}
                  onChange={(value) => filter('type', value)}
                  clearable
                />
              </SimpleGrid>
              <ErrorNotice error={categories.error} />
              <ErrorNotice error={page.error} />
              {page.isPending && <Pending />}
              {entries?.length === 0 && <Empty />}
            </Stack>
            {Boolean(entries?.length) && (
              <SellerTable minWidth={860}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{copy.time}</Table.Th>
                    <Table.Th>{copy.entryType}</Table.Th>
                    <Table.Th>{labels.paymentMethods}</Table.Th>
                    <Table.Th>{copy.category}</Table.Th>
                    <Table.Th>{copy.source}</Table.Th>
                    <Table.Th>{labels.note}</Table.Th>
                    <Table.Th ta="right">{copy.amount}</Table.Th>
                    <Table.Th ta="right">{labels.actions}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {entries?.map((entry) => (
                    <Table.Tr
                      key={entry.id}
                      id={`cash-entry-${entry.id}`}
                    >
                      <Table.Td>
                        {new Date(entry.occurredAt).toLocaleString('vi-VN')}
                      </Table.Td>
                      <Table.Td>
                        <Badge
                          variant="light"
                          color={entry.type === 'receipt' ? 'teal' : 'orange'}
                        >
                          {copy.types[entry.type]}
                        </Badge>
                      </Table.Td>
                      <Table.Td>
                        {methodNames.get(entry.paymentMethodId) ??
                          '#' + entry.paymentMethodId}
                      </Table.Td>
                      <Table.Td>
                        {entry.categoryId &&
                          (categoryNames.get(entry.categoryId) ??
                            '#' + entry.categoryId)}
                      </Table.Td>
                      <Table.Td>
                        {entry.source.document ? (
                          <Anchor
                            component={Link}
                            href={storePage(storeId, entry.source.document)}
                            underline="always"
                          >
                            {copy.sources[entry.source.type]}
                            {entry.referenceId && ` #${entry.referenceId}`}
                          </Anchor>
                        ) : (
                          <Stack gap={2}>
                            <Text size="sm">
                              {copy.sources[entry.source.type]}
                              {entry.referenceId && ` #${entry.referenceId}`}
                            </Text>
                            {entry.source.originalId &&
                              (entryIds.has(entry.source.originalId) ? (
                                <Anchor
                                  href={`#cash-entry-${entry.source.originalId}`}
                                  size="xs"
                                  underline="always"
                                >
                                  {copy.originalEntry(entry.source.originalId)}
                                </Anchor>
                              ) : (
                                <Text
                                  size="xs"
                                  c="dimmed"
                                >
                                  {copy.originalEntry(entry.source.originalId)}
                                </Text>
                              ))}
                          </Stack>
                        )}
                      </Table.Td>
                      <Table.Td>
                        <Text
                          size="sm"
                          maw={250}
                          className="[overflow-wrap:anywhere]"
                        >
                          {entry.source.note}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="right">
                        <Text
                          fw={650}
                          c={entry.type === 'receipt' ? 'teal.8' : 'red.8'}
                          className="whitespace-nowrap tabular-nums"
                        >
                          {entry.type === 'receipt' ? '+' : '−'}
                          {money(entry.amount)}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="right">
                        {reversedIds.has(entry.id) ? (
                          <Text
                            size="xs"
                            c="dimmed"
                          >
                            {copy.reversed}
                          </Text>
                        ) : (
                          canReverseCashEntry(entry) && (
                            <Button
                              variant="subtle"
                              size="xs"
                              onClick={() => {
                                setNotice('');
                                setReversing(entry);
                              }}
                            >
                              {copy.reverse}
                            </Button>
                          )
                        )}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </SellerTable>
            )}
          </Paper>
          <CursorNavigation
            cursor={cursor}
            next={page.data?.nextBeforeId}
          />
        </>
      )}
      {action && (
        <CashActionModal
          key={action}
          storeId={storeId}
          action={action}
          balances={balances.data ?? []}
          categories={categories.data ?? []}
          onClose={() => setAction(undefined)}
          onSuccess={(message) => {
            setAction(undefined);
            showLatest(message);
          }}
        />
      )}
      {reversing && (
        <ReverseCashModal
          key={reversing.id}
          storeId={storeId}
          entry={reversing}
          method={methodNames.get(reversing.paymentMethodId)}
          onClose={() => setReversing(undefined)}
          onSuccess={() => {
            setReversed((current) => [...current, reversing.id]);
            setReversing(undefined);
            showLatest(copy.reversed);
          }}
        />
      )}
    </Stack>
  );
}

function BalanceCard({ balance }: { balance: CashBalance }) {
  return (
    <Paper
      withBorder
      p="md"
    >
      <Stack gap="xs">
        <Group
          justify="space-between"
          gap="xs"
        >
          <Text fw={650}>{balance.name}</Text>
          {!balance.isActive && (
            <Badge
              color="gray"
              variant="light"
            >
              {labels.inactive}
            </Badge>
          )}
        </Group>
        <Text
          c="dimmed"
          size="sm"
        >
          {copy.balance}
        </Text>
        <Text
          fw={750}
          fz="xl"
          c={balance.balance.startsWith('-') ? 'red.8' : 'dark'}
          className="tabular-nums [overflow-wrap:anywhere]"
        >
          {money(balance.balance)}
        </Text>
        <Group
          justify="space-between"
          gap="xs"
        >
          <Text size="sm">
            {copy.totalReceipts} · {money(balance.receipts)}
          </Text>
          <Text size="sm">
            {copy.totalPayments} · {money(balance.payments)}
          </Text>
        </Group>
      </Stack>
    </Paper>
  );
}
