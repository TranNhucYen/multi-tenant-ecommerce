'use client';

import {
  Anchor,
  Badge,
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
} from '@mantine/core';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { DocumentCodeField } from '@/features/seller/components/document-code-field';
import { useDocumentCode } from '@/features/seller/hooks/use-document-code';
import { storePage } from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { useWarehouseRefresh } from '../hooks/use-warehouse-refresh';
import { inventoryLabels as copy } from '../labels';
import type { CursorPage, StockCheck } from '../types';
import {
  CursorNavigation,
  useCursor,
} from '@/features/seller/components/cursor-navigation';

export function StockChecksScreen({ storeId }: { storeId: string }) {
  const cursor = useCursor();
  const [status, setStatus] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (cursor.before) params.set('beforeId', cursor.before);
  const checks = useStoreData<CursorPage<StockCheck>>(
    storeId,
    '/stock-checks',
    params.size ? '?' + params : '',
  );

  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.checks}>
        {!creating && (
          <Button onClick={() => setCreating(true)}>{copy.newCheck}</Button>
        )}
      </SellerPageHeader>
      {creating && (
        <CreateCheck storeId={storeId} close={() => setCreating(false)} />
      )}
      <Paper withBorder>
        <Select
          m="md"
          maw={280}
          label={copy.status}
          placeholder={copy.allStatuses}
          data={Object.entries(copy.statuses).map(([value, label]) => ({
            value,
            label,
          }))}
          value={status}
          onChange={(value) => {
            setStatus(value);
            cursor.reset();
          }}
          clearable
        />
        {checks.isPending && <Pending />}
        <Group px="md">
          <ErrorNotice error={checks.error} />
        </Group>
        {checks.data &&
          (!checks.data.items.length ? (
            <Group px="md">
              <Empty />
            </Group>
          ) : (
            <SellerTable minWidth={430}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{copy.checkCode}</Table.Th>
                  <Table.Th>{copy.status}</Table.Th>
                  <Table.Th>{copy.date}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {checks.data.items.map((check) => (
                  <Table.Tr key={check.id}>
                    <Table.Td>
                      <Anchor
                        component={Link}
                        href={storePage(storeId, `stock-checks/${check.id}`)}
                        underline="always"
                      >
                        {check.code}
                      </Anchor>
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light">
                        {copy.statuses[check.status]}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      {new Date(check.createdAt).toLocaleString('vi-VN')}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </SellerTable>
          ))}
      </Paper>
      <CursorNavigation cursor={cursor} next={checks.data?.nextBeforeId} />
    </Stack>
  );
}

function CreateCheck({
  storeId,
  close,
}: {
  storeId: string;
  close: () => void;
}) {
  const router = useRouter();
  const refresh = useWarehouseRefresh(storeId, '/stock-checks');
  const documentCode = useDocumentCode(storeId, '/stock-checks');
  const [created, setCreated] = useState<string>();
  const write = useDocumentWrite<StockCheck>(
    storeId,
    '/stock-checks',
    'POST',
    refresh,
    (check) => {
      router.push(storePage(storeId, `stock-checks/${check.id}`));
      setCreated(check.code);
    },
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (created || !documentCode.data) return;
    const data = new FormData(event.currentTarget);
    if (write.uncertain && !data.has('checkedForCreatedCheck')) return;
    write.submit({
      codeReservation: documentCode.data.reservation,
      note: readField(data, 'note') || undefined,
    });
  }

  return (
    <Paper withBorder p="md">
      <form onSubmit={submit}>
        <Stack gap="sm">
          <DocumentCodeField
            label={copy.checkCode}
            documentCode={documentCode}
          />
          <Textarea
            name="note"
            label={labels.note}
            maxLength={1000}
            disabled={write.pending}
          />
          <WriteReview error={write.error} uncertain={write.uncertain} />
          {write.uncertain && (
            <Checkbox
              name="checkedForCreatedCheck"
              label={copy.checkRetryConfirmation}
              required
            />
          )}
          {created && (
            <Text c="teal" role="status">
              {created}
            </Text>
          )}
          <Group>
            <Button
              type="submit"
              loading={write.pending}
              disabled={Boolean(created) || !documentCode.data}
            >
              {copy.newCheck}
            </Button>
            <Button variant="subtle" onClick={close} disabled={write.pending}>
              {labels.cancel}
            </Button>
          </Group>
        </Stack>
      </form>
    </Paper>
  );
}
