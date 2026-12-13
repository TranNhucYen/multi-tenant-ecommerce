'use client';

import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import Link from 'next/link';
import { useState, type SubmitEvent } from 'react';
import { idPattern, readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { SellerApiError, storePage } from '@/features/seller/api/client';
import type { Product } from '@/features/seller/api/types';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { useWarehouseRefresh } from '../hooks/use-warehouse-refresh';
import { inventoryLabels as copy } from '../labels';
import {
  catalogVariants,
  variantLabel,
  type CountedItem,
  type StockCheckDetail,
  type Variant,
} from '../types';

type CountContext = {
  storeId: string;
  endpoint: string;
  refresh: () => Promise<unknown>;
};

export function StockCheckScreen({
  storeId,
  checkId,
}: {
  storeId: string;
  checkId: string;
}) {
  const endpoint = `/stock-checks/${checkId}`;
  const check = useStoreData<StockCheckDetail>(storeId, endpoint);
  const products = useStoreData<Product[]>(storeId, '/products');
  const catalog = catalogVariants(products.data ?? []);
  const refresh = useWarehouseRefresh(storeId, '/stock-checks');
  const context = { storeId, endpoint, refresh };
  const draft = check.data?.status === 'draft';
  return (
    <Stack gap="md">
      <SellerPageHeader title={check.data?.code ?? copy.checks}>
        <Button
          component={Link}
          href={storePage(storeId, 'stock-checks')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      <ErrorNotice error={check.error} />
      {check.isPending && <Pending />}
      {check.data && (
        <>
          <Group>
            <Badge variant="light">{copy.statuses[check.data.status]}</Badge>
            <Text size="sm">
              {new Date(check.data.createdAt).toLocaleString('vi-VN')}
            </Text>
          </Group>
          {check.data.note && <Text size="sm">{check.data.note}</Text>}
          {draft && (
            <StartCount
              {...context}
              options={catalog.filter(
                ({ id }) =>
                  !check.data?.items.some(({ variantId }) => variantId === id),
              )}
              catalogError={products.error}
              catalogPending={products.isPending}
            />
          )}
          {!check.data.items.length && <Empty />}
          {check.data.items.map((item) => {
            const variant = catalog.find(({ id }) => id === item.variantId);
            return (
              <CountRow
                key={item.id}
                {...context}
                item={item}
                draft={draft}
                variant={variant}
              />
            );
          })}
          {draft && (
            <CheckDisposition
              {...context}
              canComplete={Boolean(
                check.data.items.length &&
                check.data.items.every(({ countedAt }) => countedAt),
              )}
            />
          )}
        </>
      )}
    </Stack>
  );
}

function StartCount({
  storeId,
  endpoint,
  options,
  catalogError,
  catalogPending,
  refresh,
}: CountContext & {
  options: Variant[];
  catalogError: unknown;
  catalogPending: boolean;
}) {
  const [variantId, setVariantId] = useState('');
  const write = useDocumentWrite(
    storeId,
    `${endpoint}/items/${variantId}/start`,
    'PUT',
    refresh,
    () => setVariantId(''),
  );
  const knownId =
    catalogError instanceof SellerApiError && catalogError.status === 403;
  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (new RegExp(`^${idPattern}$`).test(variantId)) write.submit({});
  }
  return (
    <Paper
      withBorder
      p="md"
    >
      <form onSubmit={submit}>
        <Stack gap="sm">
          <Text size="sm">{copy.countingHint}</Text>
          <ErrorNotice error={knownId ? null : catalogError} />
          {knownId ? (
            <TextInput
              label={copy.variantId}
              value={variantId}
              onChange={(event) => setVariantId(event.currentTarget.value)}
              pattern={idPattern}
              inputMode="numeric"
              disabled={write.pending}
              required
            />
          ) : (
            <Select
              label={copy.variant}
              data={options.map((variant) => ({
                value: variant.id,
                label: variantLabel(variant),
              }))}
              value={variantId || null}
              onChange={(value) => setVariantId(value ?? '')}
              searchable
              disabled={catalogPending || write.pending}
              required
            />
          )}
          <WriteReview
            error={write.error}
            uncertain={write.uncertain}
          />
          <Button
            type="submit"
            w="fit-content"
            loading={write.pending}
            disabled={!variantId}
          >
            {copy.start}
          </Button>
        </Stack>
      </form>
    </Paper>
  );
}

function CountRow({
  storeId,
  endpoint,
  item,
  draft,
  variant,
  refresh,
}: CountContext & {
  item: CountedItem;
  draft: boolean;
  variant?: Variant;
}) {
  const [version, setVersion] = useState(0);
  const [capture, setCapture] = useState<string>();
  const [restart, setRestart] = useState(false);
  const path = `${endpoint}/items/${item.variantId}`;
  const write = useDocumentWrite(storeId, path + '/count', 'PUT', refresh);
  const reset = useDocumentWrite(
    storeId,
    path + '/start',
    'PUT',
    refresh,
    () => {
      setRestart(false);
      setCapture(undefined);
      setVersion((current) => current + 1);
    },
  );
  const pending = write.pending || reset.pending;
  const outdated = capture !== undefined && capture !== item.startedAt;
  const conflict =
    write.error instanceof SellerApiError && write.error.status === 409;

  function record(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (outdated || pending) return;
    const data = new FormData(event.currentTarget);
    write.submit({
      startedAt: capture ?? item.startedAt,
      countedQuantity: Number(readField(data, 'quantity')),
      note: readField(data, 'note') || undefined,
    });
  }

  return (
    <Paper
      withBorder
      p="md"
    >
      <Stack gap="sm">
        <Group justify="space-between">
          <Title
            order={2}
            size="h4"
          >
            {variant
              ? variantLabel(variant)
              : `${copy.variant} #${item.variantId}`}
          </Title>
          {!item.countedAt && (
            <Badge variant="light">{copy.countPending}</Badge>
          )}
        </Group>
        <SimpleGrid
          cols={{ base: 1, sm: 3 }}
          spacing="xs"
        >
          <Text size="sm">
            {copy.snapshot} · {item.systemQuantity}
          </Text>
          <Text size="sm">
            {copy.startedAt} ·{' '}
            {new Date(item.startedAt).toLocaleString('vi-VN')}
          </Text>
          {item.countedQuantity !== null && (
            <Text size="sm">
              {copy.actual} · {item.countedQuantity} · {copy.difference}{' '}
              {item.difference}
            </Text>
          )}
        </SimpleGrid>
        {item.note && <Text size="sm">{item.note}</Text>}
        {draft && !item.countedAt && (
          <form
            key={version}
            onSubmit={record}
            hidden={restart}
          >
            <Stack gap="xs">
              <TextInput
                name="quantity"
                label={copy.actual}
                type="number"
                min={0}
                max={2147483647}
                step={1}
                onChange={() =>
                  setCapture((current) => current ?? item.startedAt)
                }
                disabled={pending}
                required
              />
              <Textarea
                name="note"
                label={labels.note}
                maxLength={1000}
                onChange={() =>
                  setCapture((current) => current ?? item.startedAt)
                }
                disabled={pending}
              />
              {(outdated || conflict) && (
                <Alert color="yellow">{copy.countChanged}</Alert>
              )}
              <Button
                type="submit"
                variant="light"
                w="fit-content"
                loading={write.pending}
                disabled={outdated || reset.pending}
              >
                {copy.record}
              </Button>
            </Stack>
          </form>
        )}
        <WriteReview
          error={write.error}
          uncertain={write.uncertain}
        />
        <WriteReview
          error={reset.error}
          uncertain={reset.uncertain}
        />
        {draft && !restart && (
          <Button
            variant="subtle"
            w="fit-content"
            disabled={pending}
            onClick={() => setRestart(true)}
          >
            {copy.recount}
          </Button>
        )}
        {draft && restart && (
          <Stack gap="xs">
            <Text size="sm">{copy.recountHint}</Text>
            <Group>
              <Button
                variant="light"
                loading={reset.pending}
                onClick={() => reset.submit({ restartFrom: item.startedAt })}
              >
                {copy.recount}
              </Button>
              <Button
                variant="subtle"
                disabled={reset.pending}
                onClick={() => setRestart(false)}
              >
                {labels.back}
              </Button>
            </Group>
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}

function CheckDisposition({
  storeId,
  endpoint,
  refresh,
  canComplete,
}: CountContext & { canComplete: boolean }) {
  const [action, setAction] = useState<'complete' | 'cancel'>();
  const write = useDocumentWrite(
    storeId,
    `${endpoint}/${action ?? 'complete'}`,
    'POST',
    refresh,
  );
  const complete = action === 'complete';

  return (
    <Paper
      withBorder
      p="md"
    >
      {!action ? (
        <Group>
          <Button
            disabled={!canComplete}
            onClick={() => setAction('complete')}
          >
            {copy.finish}
          </Button>
          <Button
            color="red"
            variant="subtle"
            onClick={() => setAction('cancel')}
          >
            {copy.cancel}
          </Button>
        </Group>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!complete || canComplete) write.submit({});
          }}
        >
          <Stack gap="sm">
            <Checkbox
              key={action}
              label={complete ? copy.finishConfirm : copy.cancelConfirm}
              disabled={write.pending}
              required
            />
            <WriteReview
              error={write.error}
              uncertain={write.uncertain}
            />
            <Group>
              <Button
                type="submit"
                color={complete ? undefined : 'red'}
                loading={write.pending}
                disabled={complete && !canComplete}
              >
                {complete ? copy.finish : copy.cancel}
              </Button>
              <Button
                variant="subtle"
                disabled={write.pending}
                onClick={() => setAction(undefined)}
              >
                {labels.back}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Paper>
  );
}
