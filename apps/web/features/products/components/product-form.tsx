'use client';

import {
  Button,
  Checkbox,
  Fieldset,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Textarea,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SubmitEvent } from 'react';
import { sellerApi, storePage, storePath } from '@/features/seller/api/client';
import type { Category } from '@/features/seller/api/types';
import { ErrorNotice, Pending } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import {
  storeQueryKey,
  useStoreData,
} from '@/features/seller/hooks/use-store-data';

type VariantFields = { id: number; attributes: number[]; units: number[] };

const moneyPattern = '(?:0|[1-9][0-9]{0,12})(?:[.][0-9]{1,2})?';
const intLimit = 2_147_483_647;
const newVariant = (id: number): VariantFields => ({
  id,
  attributes: [],
  units: [],
});

function readProduct(form: HTMLFormElement, variants: VariantFields[]) {
  const data = new FormData(form);
  const read = (key: string) => String(data.get(key) ?? '').trim();
  return {
    name: read('name'),
    description: read('description') || undefined,
    categoryId: read('categoryId') || undefined,
    variants: variants.map(({ id, attributes, units }) => ({
      name: read(`${id}-name`) || undefined,
      sku: read(`${id}-sku`),
      baseUnitName: read(`${id}-unit`),
      price: read(`${id}-price`),
      barcode: read(`${id}-barcode`) || undefined,
      attributes: attributes.map((row) => ({
        name: read(`${row}-name`),
        value: read(`${row}-value`),
      })),
      additionalUnits: units.map((row) => ({
        name: read(`${row}-name`),
        conversionRate: Number(read(`${row}-rate`)),
        price: read(`${row}-price`),
        barcode: read(`${row}-barcode`) || undefined,
      })),
      openingStock: data.has(`${id}-opening`)
        ? {
            quantity: Number(read(`${id}-quantity`)),
            unitCost: read(`${id}-cost`),
            note: read(`${id}-note`) || undefined,
          }
        : undefined,
    })),
  };
}

export function ProductForm({ storeId }: { storeId: string }) {
  const [variants, setVariants] = useState(() => [newVariant(0)]);
  const [opening, setOpening] = useState<number[]>([]);
  const sequence = useRef(1);
  const categories = useStoreData<Category[]>(storeId, '/categories');
  const client = useQueryClient();
  const router = useRouter();
  const create = useMutation({
    mutationFn: (data: ReturnType<typeof readProduct>) =>
      sellerApi(storePath(storeId, '/products'), 'POST', data),
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: storeQueryKey(storeId, '/products'),
      });
      router.push(storePage(storeId, 'products'));
    },
  });

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate(readProduct(event.currentTarget, variants));
  }

  function addRow(id: number, field: 'attributes' | 'units') {
    const row = sequence.current++;
    setVariants((current) =>
      current.map((variant) =>
        variant.id === id
          ? { ...variant, [field]: [...variant[field], row] }
          : variant,
      ),
    );
  }

  function removeRow(id: number, field: 'attributes' | 'units', row: number) {
    setVariants((current) =>
      current.map((variant) =>
        variant.id === id
          ? {
              ...variant,
              [field]: variant[field].filter((value) => value !== row),
            }
          : variant,
      ),
    );
  }

  return (
    <Stack
      gap="md"
      maw={1040}
    >
      <SellerPageHeader title={labels.newProduct}>
        <Button
          component={Link}
          href={storePage(storeId, 'products')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      <ErrorNotice error={categories.error} />
      {categories.isPending && <Pending />}
      {categories.isSuccess && (
        <form onSubmit={submit}>
          <Stack>
            <Paper
              withBorder
              p={{ base: 'md', sm: 'lg' }}
            >
              <Stack gap="sm">
                <Title
                  order={2}
                  fz="md"
                >
                  {labels.productInformation}
                </Title>
                <SimpleGrid cols={{ base: 1, sm: 2 }}>
                  <TextInput
                    name="name"
                    label={labels.productName}
                    maxLength={200}
                    required
                  />
                  <Select
                    name="categoryId"
                    label={labels.categories}
                    defaultValue={
                      categories.data.find(({ isDefault }) => isDefault)?.id
                    }
                    data={categories.data.map(({ id, name }) => ({
                      value: id,
                      label: name,
                    }))}
                  />
                </SimpleGrid>
                <Textarea
                  name="description"
                  label={labels.description}
                  maxLength={5000}
                />
              </Stack>
            </Paper>
            {variants.map(({ id, attributes, units }, index) => (
              <Fieldset
                key={id}
                bg="white"
                legend={`${labels.variant} ${index + 1}`}
              >
                <Stack>
                  <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
                    <TextInput
                      name={`${id}-name`}
                      label={labels.variantName}
                      placeholder={labels.defaultVariant}
                      maxLength={150}
                    />
                    <TextInput
                      name={`${id}-sku`}
                      label={labels.sku}
                      maxLength={100}
                      required
                    />
                    <TextInput
                      name={`${id}-unit`}
                      label={labels.baseUnit}
                      maxLength={50}
                      required
                    />
                    <MoneyInput name={`${id}-price`} />
                    <TextInput
                      name={`${id}-barcode`}
                      label={labels.barcode}
                      maxLength={100}
                    />
                  </SimpleGrid>
                  {attributes.map((row) => (
                    <Group
                      key={row}
                      align="end"
                    >
                      <TextInput
                        name={`${row}-name`}
                        label={labels.attribute}
                        maxLength={100}
                        required
                        flex={1}
                      />
                      <TextInput
                        name={`${row}-value`}
                        label={labels.attributeValue}
                        maxLength={150}
                        required
                        flex={1}
                      />
                      <Button
                        variant="subtle"
                        color="red"
                        onClick={() => removeRow(id, 'attributes', row)}
                      >
                        {labels.remove}
                      </Button>
                    </Group>
                  ))}
                  {units.map((row) => (
                    <Fieldset
                      key={row}
                      legend={labels.unit}
                    >
                      <SimpleGrid cols={{ base: 1, sm: 2, md: 4 }}>
                        <TextInput
                          name={`${row}-name`}
                          label={labels.unit}
                          maxLength={50}
                          required
                        />
                        <QuantityInput
                          name={`${row}-rate`}
                          label={labels.conversionRate}
                        />
                        <MoneyInput name={`${row}-price`} />
                        <TextInput
                          name={`${row}-barcode`}
                          label={labels.barcode}
                          maxLength={100}
                        />
                      </SimpleGrid>
                      <Button
                        mt="xs"
                        variant="subtle"
                        color="red"
                        onClick={() => removeRow(id, 'units', row)}
                      >
                        {labels.remove}
                      </Button>
                    </Fieldset>
                  ))}
                  <Group>
                    <Button
                      variant="light"
                      disabled={attributes.length >= 20}
                      onClick={() => addRow(id, 'attributes')}
                    >
                      {labels.addAttribute}
                    </Button>
                    <Button
                      variant="light"
                      disabled={units.length >= 20}
                      onClick={() => addRow(id, 'units')}
                    >
                      {labels.addUnit}
                    </Button>
                    {variants.length > 1 && (
                      <Button
                        variant="subtle"
                        color="red"
                        onClick={() =>
                          setVariants(
                            variants.filter((variant) => variant.id !== id),
                          )
                        }
                      >
                        {labels.remove} {labels.variant.toLowerCase()}
                      </Button>
                    )}
                  </Group>
                  <Checkbox
                    name={`${id}-opening`}
                    label={labels.openingStock}
                    checked={opening.includes(id)}
                    onChange={(event) => {
                      const checked = event.currentTarget.checked;
                      setOpening((current) =>
                        checked
                          ? [...current, id]
                          : current.filter((value) => value !== id),
                      );
                    }}
                  />
                  {opening.includes(id) && (
                    <SimpleGrid cols={{ base: 1, sm: 3 }}>
                      <QuantityInput
                        name={`${id}-quantity`}
                        label={labels.quantity}
                      />
                      <MoneyInput
                        name={`${id}-cost`}
                        label={labels.unitCost}
                      />
                      <TextInput
                        name={`${id}-note`}
                        label={labels.note}
                        maxLength={1000}
                      />
                    </SimpleGrid>
                  )}
                </Stack>
              </Fieldset>
            ))}
            <ErrorNotice error={create.error} />
            <Group
              justify="space-between"
              p="md"
              className="sticky bottom-0 z-10 rounded-sm border border-slate-200 bg-white"
            >
              <Button
                variant="light"
                disabled={variants.length >= 100}
                onClick={() => {
                  const id = sequence.current++;
                  setVariants((current) => [...current, newVariant(id)]);
                }}
              >
                {labels.addVariant}
              </Button>
              <Button
                type="submit"
                loading={create.isPending}
              >
                {labels.save}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Stack>
  );
}

function MoneyInput({
  name,
  label = labels.price,
}: {
  name: string;
  label?: string;
}) {
  return (
    <TextInput
      name={name}
      label={label}
      inputMode="decimal"
      pattern={moneyPattern}
      required
    />
  );
}

function QuantityInput({ name, label }: { name: string; label: string }) {
  return (
    <TextInput
      name={name}
      label={label}
      type="number"
      min={1}
      max={intLimit}
      step={1}
      required
    />
  );
}
