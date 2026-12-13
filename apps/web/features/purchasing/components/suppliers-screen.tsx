'use client';

import {
  Button,
  Group,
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
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState(false);
  const refresh = useWarehouseRefresh(storeId, '/suppliers');
  const write = useDocumentWrite(storeId, '/suppliers', 'POST', refresh, () => {
    setCreating(false);
    setSaved(true);
  });

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    write.submit({
      name: readField(data, 'name'),
      phone: readField(data, 'phone') || undefined,
      email: readField(data, 'email') || undefined,
      address: readField(data, 'address') || undefined,
      taxCode: readField(data, 'taxCode') || undefined,
      note: readField(data, 'note') || undefined,
    });
  }
  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.suppliers}>
        {suppliers.isSuccess && !creating && (
          <Button
            onClick={() => {
              setCreating(true);
              setSaved(false);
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
          {copy.supplierSaved}
        </Text>
      )}
      {creating && (
        <Paper
          withBorder
          p="md"
        >
          <form onSubmit={submit}>
            <Stack gap="sm">
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <TextInput
                  name="name"
                  label={copy.supplierName}
                  maxLength={150}
                  disabled={write.pending}
                  required
                />
                <TextInput
                  name="phone"
                  label={copy.phone}
                  type="tel"
                  maxLength={30}
                  disabled={write.pending}
                />
                <TextInput
                  name="email"
                  label={copy.email}
                  type="email"
                  maxLength={254}
                  disabled={write.pending}
                />
                <TextInput
                  name="taxCode"
                  label={copy.taxCode}
                  maxLength={50}
                  disabled={write.pending}
                />
              </SimpleGrid>
              <TextInput
                name="address"
                label={copy.address}
                maxLength={500}
                disabled={write.pending}
              />
              <Textarea
                name="note"
                label={labels.note}
                maxLength={2000}
                disabled={write.pending}
              />
              <WriteReview
                error={write.error}
                uncertain={write.uncertain}
              />
              <Group>
                <Button
                  type="submit"
                  loading={write.pending}
                >
                  {copy.newSupplier}
                </Button>
                <Button
                  variant="subtle"
                  onClick={() => setCreating(false)}
                  disabled={write.pending}
                >
                  {labels.cancel}
                </Button>
              </Group>
            </Stack>
          </form>
        </Paper>
      )}
      {suppliers.data &&
        (!suppliers.data.length ? (
          <Empty />
        ) : (
          <Paper withBorder>
            <SellerTable minWidth={690}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{copy.supplierName}</Table.Th>
                  <Table.Th>{copy.phone}</Table.Th>
                  <Table.Th>{copy.email}</Table.Th>
                  <Table.Th>{copy.address}</Table.Th>
                  <Table.Th>{copy.taxCode}</Table.Th>
                  <Table.Th>{labels.note}</Table.Th>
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
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </SellerTable>
          </Paper>
        ))}
    </Stack>
  );
}
