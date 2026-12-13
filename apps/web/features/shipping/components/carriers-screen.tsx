'use client';

import {
  Badge,
  Button,
  Checkbox,
  Group,
  Paper,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useState, type SubmitEvent } from 'react';
import { useDocumentWrite } from '@/features/orders/hooks/use-document-write';
import { readField } from '@/features/orders/api';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { WriteReview } from '@/features/orders/components/write-review';
import { shippingLabels as copy } from '../labels';
import type { ShippingCarrier } from '../types';

export function CarriersScreen({ storeId }: { storeId: string }) {
  const carriers = useStoreData<ShippingCarrier[]>(
    storeId,
    '/shipping-carriers',
  );
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const selected = carriers.data?.find(({ id }) => id === editing);

  return (
    <Stack gap="md">
      <SellerPageHeader title={copy.carriers} />
      <ErrorNotice error={carriers.error} />
      {carriers.isPending && <Pending />}
      {carriers.data && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,36%)]">
          <Stack gap="sm">
            {!carriers.data.length && <Empty>{copy.noCarriers}</Empty>}
            {carriers.data.map((carrier) => (
              <Paper
                key={carrier.id}
                withBorder
                p="md"
              >
                <Group
                  justify="space-between"
                  align="start"
                >
                  <Stack
                    gap={4}
                    miw={0}
                  >
                    <Group gap="xs">
                      <Text fw={650}>{carrier.name}</Text>
                      <Badge
                        variant="light"
                        color={carrier.isActive ? 'teal' : 'gray'}
                      >
                        {carrier.isActive ? labels.active : labels.inactive}
                      </Badge>
                    </Group>
                    {carrier.phone && <Text size="sm">{carrier.phone}</Text>}
                    {carrier.trackingUrlTemplate && (
                      <Text
                        size="xs"
                        c="dimmed"
                        className="[overflow-wrap:anywhere]"
                      >
                        {carrier.trackingUrlTemplate}
                      </Text>
                    )}
                  </Stack>
                  <Button
                    variant="light"
                    onClick={() => {
                      setSaved(false);
                      setEditing(carrier.id);
                    }}
                  >
                    {copy.editCarrier}
                  </Button>
                </Group>
              </Paper>
            ))}
          </Stack>
          <Paper
            withBorder
            p="md"
          >
            <Stack gap="sm">
              <Title
                order={2}
                fz="lg"
              >
                {selected ? copy.editCarrier : copy.addCarrier}
              </Title>
              {saved && (
                <Text
                  c="teal"
                  role="status"
                >
                  {copy.carrierSaved}
                </Text>
              )}
              <CarrierForm
                key={selected?.id ?? 'new'}
                storeId={storeId}
                carrier={selected}
                refresh={carriers.refetch}
                done={() => {
                  setEditing((current) =>
                    current === (selected?.id ?? null) ? null : current,
                  );
                  setSaved(true);
                }}
                reset={() => setEditing(null)}
              />
            </Stack>
          </Paper>
        </div>
      )}
    </Stack>
  );
}

function CarrierForm({
  storeId,
  carrier,
  refresh,
  done,
  reset,
}: {
  storeId: string;
  carrier?: ShippingCarrier;
  refresh: () => Promise<unknown>;
  done: () => void;
  reset: () => void;
}) {
  const [version, setVersion] = useState(0);
  const write = useDocumentWrite(
    storeId,
    carrier ? `/shipping-carriers/${carrier.id}` : '/shipping-carriers',
    carrier ? 'PATCH' : 'POST',
    refresh,
    () => {
      setVersion((current) => current + 1);
      done();
    },
  );

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    write.submit({
      name: readField(data, 'name'),
      phone: readField(data, 'phone') || null,
      trackingUrlTemplate: readField(data, 'trackingUrlTemplate') || null,
      ...(carrier ? { isActive: data.has('active') } : {}),
    });
  }

  return (
    <form
      key={version}
      onSubmit={submit}
    >
      <Stack gap="sm">
        <TextInput
          name="name"
          label={copy.carrierName}
          defaultValue={carrier?.name}
          maxLength={150}
          disabled={write.pending}
          required
        />
        <TextInput
          name="phone"
          label={copy.phone}
          defaultValue={carrier?.phone ?? ''}
          maxLength={32}
          type="tel"
          disabled={write.pending}
        />
        <TextInput
          name="trackingUrlTemplate"
          label={copy.trackingTemplate}
          description={copy.trackingTemplateHint}
          defaultValue={carrier?.trackingUrlTemplate ?? ''}
          maxLength={2000}
          disabled={write.pending}
        />
        {carrier && (
          <Checkbox
            name="active"
            label={labels.active}
            defaultChecked={carrier.isActive}
            disabled={write.pending}
          />
        )}
        <WriteReview
          error={write.error}
          uncertain={write.uncertain}
        />
        <Group>
          <Button
            type="submit"
            loading={write.pending}
          >
            {labels.save}
          </Button>
          {carrier && (
            <Button
              variant="subtle"
              onClick={reset}
              disabled={write.pending}
            >
              {labels.cancel}
            </Button>
          )}
        </Group>
      </Stack>
    </form>
  );
}
