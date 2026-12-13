'use client';

import {
  Alert,
  Button,
  Checkbox,
  Group,
  MultiSelect,
  Paper,
  Select,
  Stack,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type SubmitEvent } from 'react';
import { moneyPattern, readField } from '@/features/orders/api';
import {
  sellerApi,
  SellerApiError,
  storePage,
  storePath,
} from '@/features/seller/api/client';
import type { Product } from '@/features/seller/api/types';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { ErrorNotice } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import {
  storeQueryKey,
  useStoreData,
} from '@/features/seller/hooks/use-store-data';
import { promotionLabels as copy } from '../labels';
import type { Promotion, PromotionDetail } from '../types';

export function PromotionForm({ storeId }: { storeId: string }) {
  const router = useRouter();
  const client = useQueryClient();
  const products = useStoreData<Product[]>(storeId, '/products');
  const [scope, setScope] = useState<Promotion['scope']>('order');
  const [discountType, setDiscount] =
    useState<Promotion['discountType']>('percentage');
  const [productIds, setProducts] = useState<string[]>([]);
  const [issue, setIssue] = useState('');
  const useKnownIds =
    products.error instanceof SellerApiError && products.error.status === 403;
  const create = useMutation({
    mutationFn: (data: object) =>
      sellerApi<PromotionDetail>(
        storePath(storeId, '/promotions'),
        'POST',
        data,
      ),
    onSuccess: async ({ id }) => {
      await client.invalidateQueries({
        queryKey: storeQueryKey(storeId, '/promotions'),
      });
      router.push(storePage(storeId, `promotions/${id}`));
    },
  });

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const startsAt = new Date(readField(fields, 'startsAt'));
    const endsAt = new Date(readField(fields, 'endsAt'));
    if (!(startsAt.getTime() < endsAt.getTime())) {
      setIssue(copy.datesInvalid);
      return;
    }
    const targets = useKnownIds
      ? [
          ...new Set(
            readField(fields, 'productIds')
              .split(',')
              .map((id) => id.trim())
              .filter(Boolean),
          ),
        ]
      : productIds;
    if (scope === 'product' && !targets.length) {
      setIssue(copy.targetsRequired);
      return;
    }
    const discountValue = readField(fields, 'discountValue');
    if (
      discountType === 'percentage' &&
      !(Number(discountValue) > 0 && Number(discountValue) <= 100)
    ) {
      setIssue(copy.percentageInvalid);
      return;
    }
    setIssue('');
    create.mutate({
      name: readField(fields, 'name'),
      description: readField(fields, 'description') || undefined,
      scope,
      discountType,
      discountValue,
      maxDiscountAmount:
        discountType === 'percentage'
          ? readField(fields, 'maxDiscountAmount') || undefined
          : undefined,
      minOrderAmount: readField(fields, 'minOrderAmount') || undefined,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      isPublic: fields.has('isPublic'),
      productIds: scope === 'product' ? targets : undefined,
    });
  }

  return (
    <Stack
      gap="md"
      maw={840}
    >
      <SellerPageHeader title={copy.create}>
        <Button
          component={Link}
          href={storePage(storeId, 'promotions')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      <Paper
        withBorder
        p="lg"
      >
        <form onSubmit={submit}>
          <Stack>
            <TextInput
              name="name"
              label={copy.name}
              maxLength={150}
              required
            />
            <Textarea
              name="description"
              label={labels.description}
              maxLength={2000}
            />
            <Group grow>
              <Select
                label={copy.scope}
                value={scope}
                data={Object.entries(copy.scopes).map(([value, label]) => ({
                  value,
                  label,
                }))}
                onChange={(value) =>
                  setScope(value === 'product' ? 'product' : 'order')
                }
                allowDeselect={false}
              />
              <Select
                label={copy.discountType}
                value={discountType}
                data={Object.entries(copy.discountTypes).map(
                  ([value, label]) => ({ value, label }),
                )}
                onChange={(value) =>
                  setDiscount(
                    value === 'fixed_amount' ? 'fixed_amount' : 'percentage',
                  )
                }
                allowDeselect={false}
              />
            </Group>
            {scope === 'product' &&
              (useKnownIds ? (
                <TextInput
                  name="productIds"
                  label={copy.targetIds}
                  description={copy.codesHint}
                  pattern="[1-9][0-9]*(, *[1-9][0-9]*)*"
                  required
                />
              ) : (
                <>
                  <ErrorNotice error={products.error} />
                  <MultiSelect
                    label={copy.targets}
                    data={
                      products.data?.map(({ id, name }) => ({
                        value: id,
                        label: name,
                      })) ?? []
                    }
                    value={productIds}
                    onChange={setProducts}
                    maxValues={500}
                    disabled={!products.isSuccess}
                    searchable
                  />
                </>
              ))}
            <Group grow>
              <TextInput
                name="discountValue"
                label={copy.value}
                inputMode="decimal"
                pattern={moneyPattern}
                required
              />
              {discountType === 'percentage' && (
                <TextInput
                  name="maxDiscountAmount"
                  label={copy.maximum}
                  inputMode="decimal"
                  pattern={moneyPattern}
                />
              )}
              <TextInput
                name="minOrderAmount"
                label={copy.minimum}
                inputMode="decimal"
                pattern={moneyPattern}
              />
            </Group>
            <Group grow>
              <TextInput
                name="startsAt"
                label={copy.start}
                type="datetime-local"
                required
              />
              <TextInput
                name="endsAt"
                label={copy.end}
                type="datetime-local"
                required
              />
            </Group>
            <Checkbox
              name="isPublic"
              label={copy.public}
              description={copy.automaticHint}
            />
            {issue && (
              <Alert
                color="red"
                role="alert"
              >
                {issue}
              </Alert>
            )}
            <ErrorNotice error={create.error} />
            <Group justify="end">
              <Button
                type="submit"
                loading={create.isPending}
              >
                {copy.create}
              </Button>
            </Group>
          </Stack>
        </form>
      </Paper>
    </Stack>
  );
}
