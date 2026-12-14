'use client';

import {
  Anchor,
  Button,
  Group,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SubmitEvent } from 'react';
import { idPattern, readField } from '@/features/orders/api';
import { money, SellerApiError, storePage } from '@/features/seller/api/client';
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
import { catalogVariants, variantLabel, type LowStockPage } from '../types';
import {
  CursorNavigation,
  useCursor,
} from '@/features/seller/components/cursor-navigation';

export function InventoryScreen({ storeId }: { storeId: string }) {
  const products = useStoreData<Product[]>(storeId, '/products');
  const router = useRouter();
  const [search, setSearch] = useState('');
  const term = search.trim().toLocaleLowerCase('vi-VN');
  const variants = catalogVariants(products.data ?? []).filter((variant) =>
    variantLabel(variant).toLocaleLowerCase('vi-VN').includes(term),
  );
  const knownId =
    products.error instanceof SellerApiError && products.error.status === 403;

  function openVariant(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = readField(new FormData(event.currentTarget), 'variantId');
    if (new RegExp(`^${idPattern}$`).test(id))
      router.push(storePage(storeId, `inventory/${id}`));
  }

  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.title}>
        <Button
          component={Link}
          href={storePage(storeId, 'inventory/low-stock')}
          variant="light"
        >
          {copy.lowStock}
        </Button>
      </SellerPageHeader>
      {products.isPending && <Pending />}
      <ErrorNotice error={products.error} />
      {knownId && (
        <Paper
          withBorder
          p="md"
        >
          <form onSubmit={openVariant}>
            <Group align="end">
              <TextInput
                name="variantId"
                label={copy.variantId}
                pattern={idPattern}
                inputMode="numeric"
                required
              />
              <Button type="submit">{copy.viewInventory}</Button>
            </Group>
          </form>
        </Paper>
      )}
      {products.data && (
        <Paper withBorder>
          <TextInput
            label={copy.search}
            value={search}
            onChange={(event) => setSearch(event.currentTarget.value)}
            m="md"
          />
          {!variants.length ? (
            <Group px="md">
              <Empty />
            </Group>
          ) : (
            <SellerTable minWidth={540}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>{labels.productName}</Table.Th>
                  <Table.Th>{labels.sku}</Table.Th>
                  <Table.Th ta="right">{copy.stock}</Table.Th>
                  <Table.Th ta="right">{copy.cost}</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {variants.map((variant) => (
                  <Table.Tr key={variant.id}>
                    <Table.Td>
                      <Anchor
                        component={Link}
                        href={storePage(storeId, `inventory/${variant.id}`)}
                        fw={600}
                        underline="always"
                      >
                        {variant.productName} · {variant.name}
                      </Anchor>
                    </Table.Td>
                    <Table.Td>{variant.sku}</Table.Td>
                    <Table.Td ta="right">
                      {variant.inventory}{' '}
                      {variant.units.find(({ isBase }) => isBase)?.name}
                    </Table.Td>
                    <Table.Td ta="right">{money(variant.costPrice)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </SellerTable>
          )}
        </Paper>
      )}
    </Stack>
  );
}

export function LowStockScreen({ storeId }: { storeId: string }) {
  const cursor = useCursor();
  const stock = useStoreData<LowStockPage>(
    storeId,
    '/inventory/low-stock',
    cursor.before ? `?beforeVariantId=${cursor.before}` : '',
  );

  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.lowStock}>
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
        <>
          <Text size="sm">
            {copy.threshold} · {stock.data.lowStockThreshold}
          </Text>
          <Paper withBorder>
            {!stock.data.items.length ? (
              <Group px="md">
                <Empty />
              </Group>
            ) : (
              <SellerTable minWidth={410}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{labels.productName}</Table.Th>
                    <Table.Th>{labels.sku}</Table.Th>
                    <Table.Th ta="right">{copy.stock}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {stock.data.items.map((item) => (
                    <Table.Tr key={item.variantId}>
                      <Table.Td>
                        <Anchor
                          component={Link}
                          href={storePage(
                            storeId,
                            `inventory/${item.variantId}`,
                          )}
                          underline="always"
                        >
                          {item.productName} · {item.variantName}
                        </Anchor>
                      </Table.Td>
                      <Table.Td>{item.sku}</Table.Td>
                      <Table.Td ta="right">{item.quantity}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </SellerTable>
            )}
          </Paper>
        </>
      )}
      <CursorNavigation
        cursor={cursor}
        next={stock.data?.nextBeforeVariantId}
      />
    </Stack>
  );
}
