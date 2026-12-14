'use client';

import {
  Button,
  Fieldset,
  Paper,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { readField } from '@/features/orders/api';
import { WriteReview } from '@/features/orders/components/write-review';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { ErrorNotice, Pending } from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { storeSettingsLabels as copy } from '../labels';
import { TimezoneSelect } from './timezone-select';

type Settings = {
  currencyCode: string;
  timezone: string;
  orderCodePrefix: string;
  invoiceCodePrefix: string;
  lowStockThreshold: number;
  deductStockAt: 'created' | 'confirmed';
  onlineRequiresConfirmation: boolean;
  useProcessingStep: boolean;
  shippingEnabled: boolean;
};

const currencyOptions = Object.entries(copy.currencyOptions).map(
  ([value, label]) => ({ value, label }),
);

export function SettingsScreen({ storeId }: { storeId: string }) {
  const settings = useStoreData<Settings>(storeId, '/settings');
  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.title} />
      <ErrorNotice error={settings.error} />
      {settings.isPending && <Pending />}
      {settings.data && (
        <SettingsForm
          storeId={storeId}
          initial={settings.data}
          refresh={settings.refetch}
        />
      )}
    </Stack>
  );
}

function SettingsForm({
  storeId,
  initial,
  refresh,
}: {
  storeId: string;
  initial: Settings;
  refresh: () => Promise<unknown>;
}) {
  const [saved, setSaved] = useState(initial);
  const [version, setVersion] = useState(0);
  const [message, setMessage] = useState('');
  const hasCurrencyOption = currencyOptions.some(
    ({ value }) => value === saved.currencyCode,
  );
  const write = useDocumentWrite<Settings>(
    storeId,
    '/settings',
    'PATCH',
    refresh,
    (result) => {
      setSaved(result);
      setVersion((value) => value + 1);
      setMessage(copy.saved);
    },
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values: Settings = {
      currencyCode: readField(fields, 'currencyCode') || saved.currencyCode,
      timezone: readField(fields, 'timezone'),
      orderCodePrefix: readField(fields, 'orderCodePrefix'),
      invoiceCodePrefix: readField(fields, 'invoiceCodePrefix'),
      lowStockThreshold: Number(readField(fields, 'lowStockThreshold')),
      deductStockAt:
        readField(fields, 'deductStockAt') === 'created'
          ? 'created'
          : 'confirmed',
      onlineRequiresConfirmation: fields.has('onlineRequiresConfirmation'),
      useProcessingStep: fields.has('useProcessingStep'),
      shippingEnabled: fields.has('shippingEnabled'),
    };
    const changed = Object.fromEntries(
      (Object.keys(values) as (keyof Settings)[])
        .filter((key) => values[key] !== saved[key])
        .map((key) => [key, values[key]]),
    );
    if (!Object.keys(changed).length) {
      setMessage(copy.noChanges);
      return;
    }
    setMessage('');
    write.submit(changed);
  }

  return (
    <Paper
      withBorder
      p="md"
      maw={880}
    >
      <form
        key={version}
        onSubmit={submit}
      >
        <Stack gap="md">
          <Fieldset
            legend={copy.regional}
            disabled={write.pending}
          >
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <Select
                name="currencyCode"
                label={copy.currency}
                defaultValue={hasCurrencyOption ? saved.currencyCode : null}
                placeholder={copy.currentCurrency(saved.currencyCode)}
                data={currencyOptions}
                allowDeselect={false}
              />
              <TimezoneSelect defaultValue={saved.timezone} />
            </SimpleGrid>
          </Fieldset>
          <Fieldset
            legend={copy.numbering}
            disabled={write.pending}
          >
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput
                name="orderCodePrefix"
                label={copy.orderPrefix}
                defaultValue={saved.orderCodePrefix}
                maxLength={30}
                required
              />
              <TextInput
                name="invoiceCodePrefix"
                label={copy.invoicePrefix}
                defaultValue={saved.invoiceCodePrefix}
                maxLength={30}
                required
              />
            </SimpleGrid>
          </Fieldset>
          <Fieldset
            legend={copy.workflow}
            disabled={write.pending}
          >
            <Stack gap="sm">
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <TextInput
                  name="lowStockThreshold"
                  label={copy.lowStock}
                  type="number"
                  min={0}
                  max={2_147_483_647}
                  step={1}
                  defaultValue={saved.lowStockThreshold}
                  required
                />
                <Select
                  name="deductStockAt"
                  label={copy.deductStockAt}
                  defaultValue={saved.deductStockAt}
                  allowDeselect={false}
                  data={[
                    { value: 'created', label: copy.deductOptions.created },
                    { value: 'confirmed', label: copy.deductOptions.confirmed },
                  ]}
                />
              </SimpleGrid>
              <Switch
                name="onlineRequiresConfirmation"
                label={copy.requireConfirmation}
                defaultChecked={saved.onlineRequiresConfirmation}
              />
              <Switch
                name="useProcessingStep"
                label={copy.useProcessingStep}
                defaultChecked={saved.useProcessingStep}
              />
              <Switch
                name="shippingEnabled"
                label={copy.shippingEnabled}
                defaultChecked={saved.shippingEnabled}
              />
            </Stack>
          </Fieldset>
          <WriteReview
            error={write.error}
            uncertain={write.uncertain}
          />
          {message && (
            <Text
              role="status"
              c="teal"
            >
              {message}
            </Text>
          )}
          <Button
            type="submit"
            loading={write.pending}
            w="fit-content"
          >
            {labels.save}
          </Button>
        </Stack>
      </form>
    </Paper>
  );
}
