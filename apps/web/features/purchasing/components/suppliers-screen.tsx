'use client';

import {
  Button,
  Group,
  Modal,
  Paper,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { useWarehouseRefresh } from '@/features/inventory/hooks/use-warehouse-refresh';
import { readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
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
import type { Supplier } from '../types';

export function SuppliersScreen({ storeId }: { storeId: string }) {
  const suppliers = useStoreData<Supplier[]>(storeId, '/suppliers');
  const [editor, setEditor] = useState<Supplier | 'new' | null>(null);
  const [saved, setSaved] = useState('');
  const refresh = useWarehouseRefresh(
    storeId,
    '/suppliers',
    '/purchase-orders',
  );
  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.suppliers}>
        {suppliers.isSuccess && !editor && (
          <Button
            onClick={() => {
              setEditor('new');
              setSaved('');
            }}
          >
            {copy.newSupplier}
          </Button>
        )}
      </SellerPageHeader>
      <ErrorNotice error={suppliers.error} />
      {suppliers.isPending && <Pending />}
      {saved && (
        <Text
          role="status"
          c="teal"
        >
          {saved}
        </Text>
      )}
      {editor && (
        <SupplierForm
          key={editor === 'new' ? 'new' : editor.id}
          storeId={storeId}
          supplier={editor === 'new' ? undefined : editor}
          refresh={refresh}
          close={() => setEditor(null)}
          done={(message) => {
            setEditor(null);
            setSaved(message);
          }}
        />
      )}
      {suppliers.data &&
        (!suppliers.data.length ? (
          <Empty />
        ) : (
          <Paper withBorder>
            <SellerTable minWidth={800}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{copy.supplierName}</Table.Th>
                  <Table.Th>{copy.phone}</Table.Th>
                  <Table.Th>{copy.email}</Table.Th>
                  <Table.Th>{copy.address}</Table.Th>
                  <Table.Th>{copy.taxCode}</Table.Th>
                  <Table.Th>{labels.note}</Table.Th>
                  <Table.Th>{labels.actions}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {suppliers.data.map((supplier) => (
                  <Table.Tr key={supplier.id}>
                    <Table.Td>
                      <Text
                        size="sm"
                        fw={650}
                      >
                        {supplier.name}
                      </Text>
                    </Table.Td>
                    <Table.Td>{supplier.phone}</Table.Td>
                    <Table.Td>{supplier.email}</Table.Td>
                    <Table.Td>{supplier.address}</Table.Td>
                    <Table.Td>{supplier.taxCode}</Table.Td>
                    <Table.Td>{supplier.note}</Table.Td>
                    <Table.Td>
                      <Button
                        variant="light"
                        size="xs"
                        disabled={editor !== null}
                        onClick={() => {
                          setEditor(supplier);
                          setSaved('');
                        }}
                      >
                        {copy.editSupplier}
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </SellerTable>
          </Paper>
        ))}
    </Stack>
  );
}

function SupplierForm({
  storeId,
  supplier,
  refresh,
  close,
  done,
}: {
  storeId: string;
  supplier?: Supplier;
  refresh: () => Promise<unknown>;
  close: () => void;
  done: (message: string) => void;
}) {
  const [unchanged, setUnchanged] = useState(false);
  const write = useDocumentWrite(
    storeId,
    supplier ? `/suppliers/${supplier.id}` : '/suppliers',
    supplier ? 'PATCH' : 'POST',
    refresh,
    () => done(supplier ? copy.supplierUpdated : copy.supplierSaved),
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const fields = {
      name: readField(data, 'name'),
      phone: readField(data, 'phone') || null,
      email: readField(data, 'email').toLowerCase() || null,
      address: readField(data, 'address') || null,
      taxCode: readField(data, 'taxCode') || null,
      note: readField(data, 'note') || null,
    };
    const keys = Object.keys(fields) as (keyof typeof fields)[];
    const updates = Object.fromEntries(
      keys
        .filter((key) =>
          supplier
            ? fields[key] !== (supplier[key] || null)
            : fields[key] !== null,
        )
        .map((key) => [key, fields[key]]),
    );
    const noChanges = Object.keys(updates).length === 0;
    setUnchanged(noChanges);
    if (!noChanges) write.submit(updates);
  }

  return (
    <Modal
      opened
      title={supplier ? copy.editSupplier : copy.newSupplier}
      onClose={() => {
        if (!write.pending) close();
      }}
    >
      <form
        onSubmit={submit}
        onChange={() => setUnchanged(false)}
      >
        <Stack gap="sm">
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              name="name"
              label={copy.supplierName}
              defaultValue={supplier?.name}
              maxLength={150}
              disabled={write.pending}
              required
            />
            <TextInput
              name="phone"
              label={copy.phone}
              defaultValue={supplier?.phone ?? ''}
              type="tel"
              maxLength={30}
              disabled={write.pending}
            />
            <TextInput
              name="email"
              label={copy.email}
              defaultValue={supplier?.email ?? ''}
              type="email"
              maxLength={254}
              disabled={write.pending}
            />
            <TextInput
              name="taxCode"
              label={copy.taxCode}
              defaultValue={supplier?.taxCode ?? ''}
              maxLength={50}
              disabled={write.pending}
            />
          </SimpleGrid>
          <TextInput
            name="address"
            label={copy.address}
            defaultValue={supplier?.address ?? ''}
            maxLength={500}
            disabled={write.pending}
          />
          <Textarea
            name="note"
            label={labels.note}
            defaultValue={supplier?.note ?? ''}
            maxLength={2000}
            disabled={write.pending}
          />
          <WriteReview
            error={write.error}
            uncertain={write.uncertain}
          />
          {unchanged && (
            <Text
              size="sm"
              role="status"
            >
              {copy.supplierUnchanged}
            </Text>
          )}
          <Group>
            <Button
              type="submit"
              loading={write.pending}
            >
              {supplier ? labels.save : copy.newSupplier}
            </Button>
            <Button
              variant="subtle"
              onClick={close}
              disabled={write.pending}
            >
              {labels.cancel}
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
