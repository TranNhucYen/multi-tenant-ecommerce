'use client';

import {
  Anchor,
  Badge,
  Button,
  Checkbox,
  Group,
  Paper,
  Stack,
  Table,
  Text,
} from '@mantine/core';
import Link from 'next/link';
import { useState } from 'react';
import { useWarehouseRefresh } from '@/features/inventory/hooks/use-warehouse-refresh';
import { inventoryLabels } from '@/features/inventory/labels';
import { catalogVariants, variantLabel } from '@/features/inventory/types';
import { minorAmount } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { money, storePage } from '@/features/seller/api/client';
import type { Product } from '@/features/seller/api/types';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import { ErrorNotice, Pending } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { purchasingLabels as copy } from '../labels';
import type { PurchaseReturnDetail as ReturnDetail, Supplier } from '../types';
import { PurchaseSettlement } from './purchase-settlement';

function displayBalance(value: bigint) {
  const fraction = value % 100n;
  return money(
    fraction === 0n
      ? String(value / 100n)
      : `${value / 100n}.${String(fraction).padStart(2, '0')}`,
  );
}

export function PurchaseReturnDetail({
  storeId,
  returnId,
}: {
  storeId: string;
  returnId: string;
}) {
  const endpoint = `/purchase-returns/${returnId}`;
  const document = useStoreData<ReturnDetail>(storeId, endpoint);
  const suppliers = useStoreData<Supplier[]>(storeId, '/suppliers');
  const products = useStoreData<Product[]>(storeId, '/products');
  const variants = new Map(
    catalogVariants(products.data ?? []).map((variant) => [
      variant.id,
      variant,
    ]),
  );
  const refresh = useWarehouseRefresh(storeId, '/purchase-returns');
  const [completing, setCompleting] = useState(false);
  const [completed, setCompleted] = useState(false);
  const complete = useDocumentWrite(
    storeId,
    endpoint + '/complete',
    'POST',
    refresh,
    () => {
      setCompleting(false);
      setCompleted(true);
    },
  );
  const record = document.data;
  const difference =
    (minorAmount(record?.totalAmount ?? '') ?? 0n) -
    (minorAmount(record?.refundedAmount ?? '') ?? 0n);
  const outstanding = difference > 0n ? difference : 0n;

  return (
    <Stack gap="md">
      <SellerPageHeader title={record?.code ?? copy.returns}>
        <Button
          component={Link}
          href={storePage(storeId, 'purchase-returns')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      {document.isPending && <Pending />}
      <ErrorNotice error={document.error} />
      {completed && (
        <Text
          c="teal"
          role="status"
        >
          {copy.returnStatuses.completed}
        </Text>
      )}
      <WriteReview
        error={complete.error}
        uncertain={complete.uncertain}
      />
      {record && (
        <>
          <Paper
            withBorder
            p="md"
          >
            <Stack gap="sm">
              <Group>
                <Badge variant="light">
                  {copy.returnStatuses[record.status]}
                </Badge>
                <Text fw={600}>
                  {suppliers.data?.find(({ id }) => id === record.supplierId)
                    ?.name ?? '#' + record.supplierId}
                </Text>
                <Text size="sm">
                  {new Date(record.createdAt).toLocaleString('vi-VN')}
                </Text>
              </Group>
              {record.reason && <Text size="sm">{record.reason}</Text>}
              <Group gap="lg">
                <Text>
                  {labels.total} · {money(record.totalAmount)}
                </Text>
                {record.status === 'completed' && (
                  <>
                    <Text>
                      {copy.refunded} · {money(record.refundedAmount)}
                    </Text>
                    <Text fw={700}>
                      {copy.outstandingRefund} · {displayBalance(outstanding)}
                    </Text>
                  </>
                )}
              </Group>
            </Stack>
          </Paper>
          <Paper withBorder>
            <SellerTable minWidth={500}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{inventoryLabels.variant}</Table.Th>
                  <Table.Th>{labels.unit}</Table.Th>
                  <Table.Th ta="right">{labels.quantity}</Table.Th>
                  <Table.Th ta="right">{copy.unitCost}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {record.items.map((item) => {
                  const variant = variants.get(item.variantId);
                  return (
                    <Table.Tr key={item.id}>
                      <Table.Td>
                        <Anchor
                          component={Link}
                          href={storePage(
                            storeId,
                            `inventory/${item.variantId}`,
                          )}
                          underline="always"
                        >
                          {variant
                            ? variantLabel(variant)
                            : `${inventoryLabels.variant} #${item.variantId}`}
                        </Anchor>
                      </Table.Td>
                      <Table.Td>
                        {item.unitName}
                        {item.conversionRate > 1 && ` × ${item.conversionRate}`}
                      </Table.Td>
                      <Table.Td ta="right">{item.quantity}</Table.Td>
                      <Table.Td ta="right">{money(item.unitCost)}</Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </SellerTable>
          </Paper>
          {record.status === 'draft' &&
            (completing ? (
              <Paper
                withBorder
                p="md"
              >
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    complete.submit({});
                  }}
                >
                  <Stack gap="sm">
                    <Checkbox
                      label={copy.confirmReturn}
                      disabled={complete.pending}
                      required
                    />
                    <Group>
                      <Button
                        type="submit"
                        loading={complete.pending}
                      >
                        {copy.completeReturn}
                      </Button>
                      <Button
                        variant="subtle"
                        onClick={() => setCompleting(false)}
                        disabled={complete.pending}
                      >
                        {labels.back}
                      </Button>
                    </Group>
                  </Stack>
                </form>
              </Paper>
            ) : (
              <Button
                w="fit-content"
                onClick={() => setCompleting(true)}
              >
                {copy.completeReturn}
              </Button>
            ))}
          {record.status === 'completed' && (
            <PurchaseSettlement
              storeId={storeId}
              endpoint={endpoint + '/refunds'}
              history={record.refunds}
              balance={record.refundedAmount}
              maximum={outstanding}
              refund
              enabled={document.isSuccess}
              refresh={refresh}
            />
          )}
        </>
      )}
    </Stack>
  );
}
