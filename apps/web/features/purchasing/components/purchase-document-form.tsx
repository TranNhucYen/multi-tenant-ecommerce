'use client';

import {
  Alert,
  Button,
  Fieldset,
  Group,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  TextInput,
  Textarea,
} from '@mantine/core';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type SubmitEvent } from 'react';
import { useWarehouseRefresh } from '@/features/inventory/hooks/use-warehouse-refresh';
import { inventoryLabels } from '@/features/inventory/labels';
import { catalogVariants, variantLabel } from '@/features/inventory/types';
import {
  idPattern,
  minorAmount,
  moneyPattern,
  readField,
} from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { DocumentCodeField } from '@/features/seller/components/document-code-field';
import { useDocumentCode } from '@/features/seller/hooks/use-document-code';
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
import { purchasingLabels as copy } from '../labels';
import type { Supplier } from '../types';
import type { PurchaseKind } from './purchase-list';

export function PurchaseDocumentForm({
  storeId,
  kind,
}: {
  storeId: string;
  kind: PurchaseKind;
}) {
  const order = kind === 'purchase-orders';
  const title = order ? copy.newOrder : copy.newReturn;
  const maxLines = order ? 500 : 100;
  const maxQuantity = order ? 1_000_000 : 2_147_483_647;
  const router = useRouter();
  const documentCode = useDocumentCode(storeId, '/' + kind);
  const products = useStoreData<Product[]>(storeId, '/products');
  const suppliers = useStoreData<Supplier[]>(storeId, '/suppliers');
  const refresh = useWarehouseRefresh(storeId, '/' + kind);
  const write = useDocumentWrite<{ id: string }>(
    storeId,
    '/' + kind,
    'POST',
    refresh,
    ({ id }) => router.push(storePage(storeId, `${kind}/${id}`)),
  );
  const nextLine = useRef(1);
  const [lines, setLines] = useState([0]);
  const [invalid, setInvalid] = useState(false);
  const units = catalogVariants(products.data ?? []).flatMap((variant) =>
    variant.units.map((unit) => ({
      value: unit.id,
      label: `${variantLabel(variant)} · ${unit.name}`,
      variantId: variant.id,
      rate: unit.conversionRate,
    })),
  );
  const knownSupplier =
    suppliers.error instanceof SellerApiError && suppliers.error.status === 403;
  const knownUnit =
    products.error instanceof SellerApiError && products.error.status === 403;
  const available =
    (knownSupplier || Boolean(suppliers.data?.length)) &&
    (knownUnit || units.length > 0);

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (write.pending || !available || !documentCode.data) return;
    const data = new FormData(event.currentTarget);
    const items = lines.map((line) => {
      const variantUnitId = readField(data, `unit-${line}`);
      const unit = units.find(({ value }) => value === variantUnitId);
      const variantId = knownUnit
        ? readField(data, `variant-${line}`)
        : unit?.variantId;
      return {
        variantId,
        variantUnitId,
        quantity: Number(readField(data, `quantity-${line}`)),
        unitCost: readField(data, `cost-${line}`),
        rate: unit?.rate ?? 1,
      };
    });
    const valid =
      new Set(items.map(({ variantId }) => variantId)).size === items.length &&
      items.every(
        ({ variantId, variantUnitId, quantity, unitCost, rate }) =>
          variantId &&
          variantUnitId &&
          Number.isInteger(quantity) &&
          quantity > 0 &&
          quantity <= Math.min(maxQuantity, Math.floor(2_147_483_647 / rate)) &&
          minorAmount(unitCost) !== undefined,
      );
    setInvalid(!valid);
    if (!valid) return;
    const note = readField(data, 'note') || undefined;
    write.submit({
      supplierId: readField(data, 'supplierId'),
      codeReservation: documentCode.data.reservation,
      ...(order ? { note } : { reason: note }),
      items: items.map(({ variantId, variantUnitId, quantity, unitCost }) => ({
        variantId,
        variantUnitId,
        quantity,
        unitCost,
      })),
    });
  }

  return (
    <Stack gap="md" maw={920} mx="auto">
      <SellerPageHeader title={title}>
        <Button
          component={Link}
          href={storePage(storeId, kind)}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      <Paper withBorder p="md">
        <form onSubmit={submit}>
          <Stack gap="sm">
            <ErrorNotice error={knownSupplier ? null : suppliers.error} />
            <ErrorNotice error={knownUnit ? null : products.error} />
            {(suppliers.isPending || products.isPending) && <Pending />}
            {suppliers.data?.length === 0 && (
              <Button
                component={Link}
                href={storePage(storeId, 'suppliers')}
                variant="light"
                w="fit-content"
              >
                {copy.newSupplier}
              </Button>
            )}
            {products.isSuccess && !units.length && (
              <Empty>{inventoryLabels.noUnit}</Empty>
            )}
            <DocumentCodeField
              label={order ? copy.orderCode : copy.returnCode}
              documentCode={documentCode}
            />
            {knownSupplier ? (
              <TextInput
                name="supplierId"
                label={copy.supplierId}
                pattern={idPattern}
                inputMode="numeric"
                disabled={write.pending}
                required
              />
            ) : (
              <Select
                name="supplierId"
                label={copy.supplier}
                data={
                  suppliers.data?.map(({ id, name }) => ({
                    value: id,
                    label: name,
                  })) ?? []
                }
                searchable
                disabled={write.pending || !suppliers.data?.length}
                required
              />
            )}
            {lines.map((line) => (
              <Fieldset key={line}>
                <Stack gap="sm">
                  {knownUnit ? (
                    <SimpleGrid cols={{ base: 1, sm: 2 }}>
                      <TextInput
                        name={`variant-${line}`}
                        label={inventoryLabels.variantId}
                        pattern={idPattern}
                        inputMode="numeric"
                        disabled={write.pending}
                        required
                      />
                      <TextInput
                        name={`unit-${line}`}
                        label={copy.unitId}
                        pattern={idPattern}
                        inputMode="numeric"
                        disabled={write.pending}
                        required
                      />
                    </SimpleGrid>
                  ) : (
                    <Select
                      name={`unit-${line}`}
                      label={copy.chooseUnit}
                      data={units}
                      searchable
                      disabled={write.pending || !units.length}
                      required
                    />
                  )}
                  <SimpleGrid cols={{ base: 1, sm: 2 }}>
                    <TextInput
                      name={`quantity-${line}`}
                      label={labels.quantity}
                      type="number"
                      min={1}
                      max={maxQuantity}
                      step={1}
                      disabled={write.pending}
                      required
                    />
                    <TextInput
                      name={`cost-${line}`}
                      label={copy.unitCost}
                      inputMode="decimal"
                      pattern={moneyPattern}
                      disabled={write.pending}
                      required
                    />
                  </SimpleGrid>
                  {lines.length > 1 && (
                    <Button
                      variant="subtle"
                      color="red"
                      w="fit-content"
                      disabled={write.pending}
                      onClick={() =>
                        setLines((current) =>
                          current.filter((id) => id !== line),
                        )
                      }
                    >
                      {labels.remove}
                    </Button>
                  )}
                </Stack>
              </Fieldset>
            ))}
            <Button
              variant="light"
              w="fit-content"
              disabled={lines.length >= maxLines || write.pending}
              onClick={() => {
                const id = nextLine.current++;
                setLines((current) => [...current, id]);
              }}
            >
              {copy.addLine}
            </Button>
            <Textarea
              name="note"
              label={order ? labels.note : copy.returnReason}
              maxLength={2000}
              disabled={write.pending}
            />
            {invalid && (
              <Alert color="red" role="alert">
                {copy.invalidLines}
              </Alert>
            )}
            <WriteReview
              error={write.error}
              uncertain={write.uncertain}
              confirmMissingDocument
            />
            <Button
              type="submit"
              loading={write.pending}
              disabled={!available || !documentCode.data}
            >
              {title}
            </Button>
          </Stack>
        </form>
      </Paper>
    </Stack>
  );
}
