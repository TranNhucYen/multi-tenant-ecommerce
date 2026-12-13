'use client';

import {
  Badge,
  Button,
  Group,
  Paper,
  Stack,
  Table,
  Text,
  TextInput,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import {
  money,
  sellerApi,
  storePage,
  storePath,
} from '@/features/seller/api/client';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerTable } from '@/features/seller/components/seller-table';
import type { Product } from '@/features/seller/api/types';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import {
  storeQueryKey,
  useStoreData,
} from '@/features/seller/hooks/use-store-data';

export function ProductsScreen({ storeId }: { storeId: string }) {
  const [search, setSearch] = useState('');
  const products = useStoreData<Product[]>(storeId, '/products');
  const client = useQueryClient();
  const publish = useMutation({
    mutationFn: (product: Product) =>
      sellerApi(
        storePath(storeId, `/products/${product.id}/publication`),
        'PATCH',
        {
          isPublished: !product.isPublished,
        },
      ),
    onSuccess: () =>
      client.invalidateQueries({
        queryKey: storeQueryKey(storeId, '/products'),
      }),
  });
  const term = search.trim().toLowerCase();
  const visible = products.data?.filter(
    (product) =>
      product.name.toLowerCase().includes(term) ||
      product.variants.some(({ sku }) => sku.toLowerCase().includes(term)),
  );

  return (
    <Stack gap="md">
      <SellerPageHeader title={labels.products}>
        <Button
          component={Link}
          href={storePage(storeId, 'products/new')}
          mih={44}
        >
          {labels.newProduct}
        </Button>
      </SellerPageHeader>
      <ErrorNotice error={products.error ?? publish.error} />
      <Paper withBorder>
        <Group
          p="md"
          justify="space-between"
          align="end"
          className="border-b border-slate-200"
        >
          <TextInput
            label={labels.searchProducts}
            placeholder={labels.search}
            value={search}
            w={{ base: '100%', sm: 320 }}
            onChange={(event) => setSearch(event.currentTarget.value)}
          />
          {visible && (
            <Text
              size="sm"
              c="gray.7"
              role="status"
            >
              {labels.productResults(visible.length)}
            </Text>
          )}
        </Group>
        {products.isPending && <Pending />}
        {visible?.length === 0 && (
          <div className="px-4">
            <Empty>{search ? labels.noMatches : labels.empty}</Empty>
          </div>
        )}
        {visible && visible.length > 0 && (
          <>
            <div className="divide-y divide-slate-200 md:hidden">
              {visible.map((product) => (
                <Stack
                  key={product.id}
                  gap="xs"
                  p="md"
                >
                  <Group
                    align="start"
                    justify="space-between"
                    wrap="nowrap"
                  >
                    <ProductName product={product} />
                    <Publication
                      isPublished={product.isPublished}
                      disabled={publish.isPending}
                      onToggle={() => publish.mutate(product)}
                    />
                  </Group>
                  {product.variants.map((variant) => (
                    <Stack
                      key={variant.id}
                      gap={6}
                      p="xs"
                      className="rounded-sm bg-slate-50"
                    >
                      <Group
                        justify="space-between"
                        align="start"
                        gap="xs"
                        wrap="nowrap"
                      >
                        <VariantName variant={variant} />
                        <Text
                          size="xs"
                          className="shrink-0 tabular-nums"
                        >
                          {labels.stock}: {variant.inventory}{' '}
                          {variant.units.find(({ isBase }) => isBase)?.name}
                        </Text>
                      </Group>
                      <VariantPrices units={variant.units} />
                    </Stack>
                  ))}
                </Stack>
              ))}
            </div>
            <div className="hidden md:block">
              <SellerTable minWidth={720}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{labels.productName}</Table.Th>
                    <Table.Th>
                      {labels.variant} / {labels.sku}
                    </Table.Th>
                    <Table.Th>{labels.price}</Table.Th>
                    <Table.Th ta="right">{labels.stock}</Table.Th>
                    <Table.Th>{labels.orderStatus}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                {visible.map((product) => (
                  <Table.Tbody
                    key={product.id}
                    className="border-b border-slate-200 last:border-b-0"
                  >
                    {(product.variants.length
                      ? product.variants
                      : [undefined]
                    ).map((variant, index) => (
                      <Table.Tr key={variant?.id ?? product.id}>
                        {index === 0 && (
                          <Table.Td
                            rowSpan={Math.max(1, product.variants.length)}
                            w="26%"
                          >
                            <ProductName product={product} />
                          </Table.Td>
                        )}
                        <Table.Td>
                          {variant ? <VariantName variant={variant} /> : '—'}
                        </Table.Td>
                        <Table.Td>
                          {variant ? (
                            <VariantPrices units={variant.units} />
                          ) : (
                            '—'
                          )}
                        </Table.Td>
                        <Table.Td ta="right">
                          <Text
                            size="sm"
                            fw={600}
                            className="tabular-nums"
                          >
                            {variant?.inventory ?? '—'}{' '}
                            {variant?.units.find(({ isBase }) => isBase)?.name}
                          </Text>
                        </Table.Td>
                        {index === 0 && (
                          <Table.Td
                            rowSpan={Math.max(1, product.variants.length)}
                            w={168}
                          >
                            <Publication
                              isPublished={product.isPublished}
                              disabled={publish.isPending}
                              onToggle={() => publish.mutate(product)}
                            />
                          </Table.Td>
                        )}
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                ))}
              </SellerTable>
            </div>
          </>
        )}
      </Paper>
    </Stack>
  );
}

type Variant = Product['variants'][number];

function ProductName({ product }: { product: Product }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <Text
        size="sm"
        fw={650}
      >
        {product.name}
      </Text>
      <Text
        size="xs"
        c="dimmed"
      >
        {product.category.name}
      </Text>
    </div>
  );
}

function VariantName({ variant }: { variant: Variant }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <Text size="sm">{variant.name}</Text>
      <Text
        size="xs"
        c="dimmed"
      >
        {variant.sku}
      </Text>
    </div>
  );
}

function VariantPrices({ units }: { units: Variant['units'] }) {
  return (
    <Stack gap={3}>
      {units.map((unit) => (
        <Group
          key={unit.id}
          gap="xs"
          justify="space-between"
          wrap="nowrap"
        >
          <Text
            size="xs"
            c="dimmed"
            className="[overflow-wrap:anywhere]"
          >
            {unit.name}
          </Text>
          <Text
            size="sm"
            fw={550}
            className="tabular-nums whitespace-nowrap"
          >
            {money(unit.price)}
          </Text>
        </Group>
      ))}
    </Stack>
  );
}

function Publication({
  isPublished,
  disabled,
  onToggle,
}: {
  isPublished: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <Stack
      gap={4}
      align="start"
      className="shrink-0"
    >
      <Badge
        variant="light"
        color={isPublished ? 'teal' : 'gray'}
      >
        {isPublished ? labels.published : labels.unpublished}
      </Badge>
      <Button
        size="compact-xs"
        variant="subtle"
        className="max-md:min-h-11"
        disabled={disabled}
        onClick={onToggle}
      >
        {isPublished ? labels.unpublish : labels.publish}
      </Button>
    </Stack>
  );
}
