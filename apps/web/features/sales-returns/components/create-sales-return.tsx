'use client';

import {
  Button,
  Checkbox,
  Fieldset,
  Group,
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
import { salesReturnLabels as copy } from '../labels';

export function CreateSalesReturn({
  storeId,
  endpoint,
  order,
  reserved,
  eligible,
  refresh,
  close,
  done,
}: {
  storeId: string;
  endpoint: string;
  order: OrderDetail;
  reserved: Map<string, number>;
  eligible: boolean;
  refresh: () => Promise<unknown>;
  close: () => void;
  done: () => void;
}) {
  const [validation, setValidation] = useState(false);
  const write = useDocumentWrite(storeId, endpoint, 'POST', refresh, done);
  const available = order.orderItems.map((item) => ({
    ...item,
    maximum: Math.max(0, item.quantity - (reserved.get(item.id) ?? 0)),
  }));

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!eligible) return;
    const data = new FormData(event.currentTarget);
    const lines = available.map(({ id, maximum }) => ({
      item: {
        orderItemId: id,
        quantity: Number(readField(data, `quantity-${id}`)),
        restock: data.has(`restock-${id}`),
      },
      maximum,
    }));
    const items = lines.filter(({ item }) => item.quantity !== 0);
    if (
      !items.length ||
      items.length > 100 ||
      items.some(
        ({ item, maximum }) =>
          !Number.isInteger(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > maximum,
      )
    ) {
      setValidation(true);
      return;
    }
    setValidation(false);
    write.submit({
      code: readField(data, 'code'),
      reason: readField(data, 'reason'),
      items: items.map(({ item }) => item),
    });
  }

  return (
    <form onSubmit={submit}>
      <Stack gap="sm">
        <TextInput
          name="code"
          label={copy.code}
          maxLength={100}
          disabled={write.pending}
          required
        />
        <Textarea
          name="reason"
          label={copy.reason}
          maxLength={2000}
          disabled={write.pending}
          required
        />
        {available.map(({ id, productName, sku, unitName, maximum }) => (
          <Fieldset
            key={id}
            legend={`${productName} · ${sku} · ${unitName}`}
          >
            <Text
              size="sm"
              mb="xs"
            >
              {copy.returnable} · {maximum}
            </Text>
            <SimpleGrid
              cols={{ base: 1, sm: 2 }}
              spacing="xs"
            >
              <TextInput
                name={`quantity-${id}`}
                label={copy.returnQuantity}
                type="number"
                min={0}
                max={maximum}
                step={1}
                defaultValue="0"
                disabled={write.pending || maximum === 0}
                required
              />
              <Checkbox
                name={`restock-${id}`}
                label={copy.restock}
                disabled={write.pending || maximum === 0}
              />
            </SimpleGrid>
          </Fieldset>
        ))}
        {validation && (
          <Text
            size="sm"
            c="red"
            role="alert"
          >
            {copy.invalidItems}
          </Text>
        )}
        <WriteReview
          error={write.error}
          uncertain={write.uncertain}
        />
        <Group>
          <Button
            type="submit"
            loading={write.pending}
            disabled={!eligible}
          >
            {copy.create}
          </Button>
          <Button
            variant="subtle"
            onClick={close}
            disabled={write.pending}
          >
            {labels.cancel}
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
