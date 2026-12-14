'use client';

import { Anchor, Badge, Button, Paper, Stack, Table } from '@mantine/core';
import Link from 'next/link';
import { inventoryLabels } from '@/features/inventory/labels';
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
import type { PurchaseOrder, PurchaseReturn, Supplier } from '../types';

export type PurchaseKind = 'purchase-orders' | 'purchase-returns';

export function PurchaseList({
  storeId,
  kind,
}: {
  storeId: string;
  kind: PurchaseKind;
}) {
  return kind === 'purchase-orders' ? (
    <OrdersList storeId={storeId} />
  ) : (
    <ReturnsList storeId={storeId} />
  );
}

function OrdersList({ storeId }: { storeId: string }) {
  const orders = useStoreData<PurchaseOrder[]>(storeId, '/purchase-orders');
  return (
    <DocumentsList
      storeId={storeId}
      kind="purchase-orders"
      pending={orders.isPending}
      error={orders.error}
      documents={orders.data?.map((order) => ({
        ...order,
        statusLabel: order.receivingStopped
          ? copy.receivingStopped
          : copy.orderStatuses[order.status],
        supplierName: order.supplier.name,
      }))}
    />
  );
}

function ReturnsList({ storeId }: { storeId: string }) {
  const returns = useStoreData<PurchaseReturn[]>(storeId, '/purchase-returns');
  const suppliers = useStoreData<Supplier[]>(storeId, '/suppliers');
  const names = new Map(suppliers.data?.map(({ id, name }) => [id, name]));
  return (
    <DocumentsList
      storeId={storeId}
      kind="purchase-returns"
      pending={returns.isPending}
      error={returns.error}
      documents={returns.data?.map((document) => ({
        ...document,
        statusLabel: copy.returnStatuses[document.status],
        supplierName:
          names.get(document.supplierId) ?? '#' + document.supplierId,
      }))}
    />
  );
}

function DocumentsList({
  storeId,
  kind,
  pending,
  error,
  documents,
}: {
  storeId: string;
  kind: PurchaseKind;
  pending: boolean;
  error: unknown;
  documents?: {
    id: string;
    code: string;
    statusLabel: string;
    supplierName: string;
    totalAmount: string;
    createdAt: string;
  }[];
}) {
  const order = kind === 'purchase-orders';
  return (
    <Stack gap="md">
      <SellerPageHeader title={order ? copy.orders : copy.returns}>
        <Button
          component={Link}
          href={storePage(storeId, kind + '/new')}
        >
          {order ? copy.newOrder : copy.newReturn}
        </Button>
      </SellerPageHeader>
      <ErrorNotice error={error} />
      {pending && <Pending />}
      {documents &&
        (!documents.length ? (
          <Empty />
        ) : (
          <Paper withBorder>
            <SellerTable minWidth={580}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>
                    {order ? copy.orderCode : copy.returnCode}
                  </Table.Th>
                  <Table.Th>{copy.supplier}</Table.Th>
                  <Table.Th>{inventoryLabels.status}</Table.Th>
                  <Table.Th>{inventoryLabels.date}</Table.Th>
                  <Table.Th ta="right">{labels.total}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {documents.map((document) => (
                  <Table.Tr key={document.id}>
                    <Table.Td>
                      <Anchor
                        component={Link}
                        href={storePage(storeId, `${kind}/${document.id}`)}
                        underline="always"
                      >
                        {document.code}
                      </Anchor>
                    </Table.Td>
                    <Table.Td>{document.supplierName}</Table.Td>
                    <Table.Td>
                      <Badge variant="light">{document.statusLabel}</Badge>
                    </Table.Td>
                    <Table.Td>
                      {new Date(document.createdAt).toLocaleString('vi-VN')}
                    </Table.Td>
                    <Table.Td ta="right">
                      {money(document.totalAmount)}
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
