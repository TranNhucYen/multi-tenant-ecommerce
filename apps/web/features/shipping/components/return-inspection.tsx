'use client';

import {
  Button,
  Checkbox,
  Fieldset,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import type { OrderDetail } from '@/features/seller/api/types';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { shippingLabels as copy } from '../labels';
import type { Shipment } from '../types';

export function ReturnInspection({
  storeId,
  endpoint,
  order,
  shipment,
  refresh,
}: {
  storeId: string;
  endpoint: string;
  order: OrderDetail;
  shipment: Shipment;
  refresh: () => Promise<unknown>;
}) {
  const [validation, setValidation] = useState('');
  const [saved, setSaved] = useState(false);
  const write = useDocumentWrite(
    storeId,
    `${endpoint}/return-inspection`,
    'POST',
    refresh,
    () => setSaved(true),
  );
  const variants = new Map<string, { name: string; maximum: number }>();
  for (const item of order.orderItems) {
    variants.set(item.variantId, {
      name: `${item.productName} · ${item.sku}`,
      maximum: (variants.get(item.variantId)?.maximum ?? 0) + item.baseQuantity,
    });
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const items = [...variants].map(([variantId, { maximum }]) => {
      const receivedBaseQuantity = Number(
        readField(data, `received-${variantId}`),
      );
      const sellableBaseQuantity = Number(
        readField(data, `sellable-${variantId}`),
      );
      return {
        maximum,
        item: { variantId, receivedBaseQuantity, sellableBaseQuantity },
      };
    });
    if (
      items.some(({ maximum, item }) => {
        const { receivedBaseQuantity, sellableBaseQuantity } = item;
        return (
          !Number.isInteger(receivedBaseQuantity) ||
          !Number.isInteger(sellableBaseQuantity) ||
          sellableBaseQuantity < 0 ||
          sellableBaseQuantity > receivedBaseQuantity ||
          receivedBaseQuantity > maximum ||
          receivedBaseQuantity > 2147483647
        );
      })
    ) {
      setValidation(copy.invalidInspection);
      return;
    }
    setValidation('');
    write.submit({
      note: readField(data, 'note'),
      items: items
        .map(({ item }) => item)
        .filter(({ receivedBaseQuantity }) => receivedBaseQuantity > 0),
    });
  }

  const inspection = shipment.returnInspection;
  return (
    <Stack gap="xs">
      <Text
        size="sm"
        fw={600}
      >
        {copy.inspection}
      </Text>
      {saved && (
        <Text
          size="sm"
          c="teal"
          role="status"
        >
          {copy.inspectionSaved}
        </Text>
      )}
      {inspection ? (
        <Stack gap={4}>
          <Text
            size="sm"
            c="dimmed"
          >
            {new Date(inspection.occurredAt).toLocaleString('vi-VN')}
          </Text>
          <Text size="sm">{inspection.note}</Text>
          {!inspection.items.length && <Text size="sm">{copy.unreceived}</Text>}
          {inspection.items.map((item) => (
            <Text
              key={item.variantId}
              size="sm"
            >
              {variants.get(item.variantId)?.name ?? item.variantId} ·{' '}
              {copy.received} {item.receivedBaseQuantity} · {copy.sellable}{' '}
              {item.sellableBaseQuantity}
            </Text>
          ))}
        </Stack>
      ) : (
        <form onSubmit={submit}>
          <Stack gap="xs">
            <Text
              size="sm"
              c="dimmed"
            >
              {copy.inspectionHelp}
            </Text>
            {[...variants].map(([id, { name, maximum }]) => (
              <Fieldset
                key={id}
                legend={name}
              >
                <Text
                  size="sm"
                  mb="xs"
                >
                  {copy.expected} · {maximum}
                </Text>
                <SimpleGrid
                  cols={{ base: 1, sm: 2 }}
                  spacing="xs"
                >
                  <TextInput
                    name={`received-${id}`}
                    label={copy.received}
                    type="number"
                    min={0}
                    max={maximum}
                    step={1}
                    defaultValue="0"
                    disabled={write.pending}
                    required
                  />
                  <TextInput
                    name={`sellable-${id}`}
                    label={copy.sellable}
                    type="number"
                    min={0}
                    max={maximum}
                    step={1}
                    defaultValue="0"
                    disabled={write.pending}
                    required
                  />
                </SimpleGrid>
              </Fieldset>
            ))}
            <Textarea
              name="note"
              label={labels.note}
              maxLength={2000}
              disabled={write.pending}
              required
            />
            <Checkbox
              label={copy.acknowledgeInspection}
              disabled={write.pending}
              required
            />
            {validation && (
              <Text
                c="red"
                size="sm"
                role="alert"
              >
                {validation}
              </Text>
            )}
            <WriteReview
              error={write.error}
              uncertain={write.uncertain}
            />
            <Button
              type="submit"
              variant="light"
              w="fit-content"
              loading={write.pending}
            >
              {copy.inspection}
            </Button>
          </Stack>
        </form>
      )}
    </Stack>
  );
}
