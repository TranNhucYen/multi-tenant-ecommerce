'use client';

import {
  Anchor,
  Button,
  Group,
  Paper,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import Link from 'next/link';
import { money, storePage } from '@/features/seller/api/client';
import type { Product } from '@/features/seller/api/types';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { inventoryLabels as copy } from '../labels';
import {
  catalogVariants,
  variantLabel,
  type CursorPage,
  type InventoryLevel,
  type StockMovement,
} from '../types';
import {
  CursorNavigation,
  useCursor,
} from '@/features/seller/components/cursor-navigation';
import { StockActions } from './stock-actions';

function referencePath(item: StockMovement) {
  if (!item.referenceId) return;
  const paths: Record<string, string> = {
    order: 'orders',
    purchase_order: 'purchase-orders',
    purchase_return: 'purchase-returns',
    stock_check: 'stock-checks',
  };
  const path = paths[item.referenceType ?? ''];
  if (path) return `${path}/${item.referenceId}`;
}

export function VariantInventory({
  storeId,
  variantId,
}: {
  storeId: string;
  variantId: string;
}) {
  const endpoint = `/inventory/${variantId}`;
  const stock = useStoreData<InventoryLevel>(storeId, endpoint);
  const products = useStoreData<Product[]>(storeId, '/products');
  const variant = catalogVariants(products.data ?? []).find(
    ({ id }) => id === variantId,
  );
  const unit = variant?.units.find(({ isBase }) => isBase)?.name;
  const first = useStoreData<CursorPage<StockMovement>>(
    storeId,
    endpoint + '/movements',
  );
  const cursor = useCursor();
  const movements = useStoreData<CursorPage<StockMovement>>(
    storeId,
    endpoint + '/movements',
    cursor.before ? `?beforeId=${cursor.before}` : '',
  );

  return (
    <Stack gap="md">
      <SellerPageHeader
        title={
          variant ? variantLabel(variant) : `${copy.variant} #${variantId}`
        }
      >
        <Button
          component={Link}
          href={storePage(storeId, 'inventory')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      {stock.isPending && <Pending />}
      <ErrorNotice error={stock.error} />
      {stock.data && (
        <Paper
          withBorder
          p="md"
        >
          <Stack gap="xs">
            <Group gap="lg">
              <Text fw={650}>
                {copy.stock} · {stock.data.quantity} {unit}
              </Text>
              {variant && (
                <Text size="sm">
                  {copy.cost} · {money(variant.costPrice)}
                </Text>
              )}
            </Group>
            <Text
              size="sm"
              c="dimmed"
            >
              {copy.updated} ·{' '}
              {new Date(stock.data.updatedAt).toLocaleString('vi-VN')}
            </Text>
            <StockActions
              storeId={storeId}
              endpoint={endpoint}
              quantity={stock.data.quantity}
              canOpen={
                stock.data.quantity === 0 &&
                first.isSuccess &&
                !first.data.items.length
              }
            />
          </Stack>
        </Paper>
      )}
      <Paper withBorder>
        <Title
          order={2}
          size="h4"
          p="md"
        >
          {copy.history}
        </Title>
        {movements.isPending && (
          <Group px="md">
            <Pending />
          </Group>
        )}
        <Group px="md">
          <ErrorNotice error={movements.error} />
        </Group>
        {movements.data &&
          (!movements.data.items.length ? (
            <Group px="md">
              <Empty />
            </Group>
          ) : (
            <SellerTable minWidth={680}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{copy.date}</Table.Th>
                  <Table.Th>{copy.movement}</Table.Th>
                  <Table.Th ta="right">{copy.change}</Table.Th>
                  <Table.Th ta="right">{copy.after}</Table.Th>
                  <Table.Th>{copy.reference}</Table.Th>
                  <Table.Th>{labels.note}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {movements.data.items.map((item) => {
                  const href = referencePath(item);
                  return (
                    <Table.Tr key={item.id}>
                      <Table.Td>
                        {new Date(item.createdAt).toLocaleString('vi-VN')}
                      </Table.Td>
                      <Table.Td>{copy.movements[item.type]}</Table.Td>
                      <Table.Td ta="right">
                        {item.quantityChange > 0 ? '+' : ''}
                        {item.quantityChange}
                      </Table.Td>
                      <Table.Td ta="right">{item.quantityAfter}</Table.Td>
                      <Table.Td>
                        {href ? (
                          <Anchor
                            component={Link}
                            href={storePage(storeId, href)}
                            underline="always"
                          >
                            #{item.referenceId}
                          </Anchor>
                        ) : (
                          item.referenceId && `#${item.referenceId}`
                        )}
                      </Table.Td>
                      <Table.Td>{item.note}</Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </SellerTable>
          ))}
      </Paper>
      <CursorNavigation
        cursor={cursor}
        next={movements.data?.nextBeforeId}
      />
    </Stack>
  );
}
