'use client';

import { Select, Stack, Text, TextInput } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { useState } from 'react';
import { SellerApiError } from '@/features/seller/api/client';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { idPattern } from '../api';
import { orderLabels as copy } from '../labels';

export interface CustomerChoice {
  id: string;
  fullName?: string;
  email?: string | null;
  phone?: string | null;
}

export function useCustomerChoice(storeId: string) {
  const [selected, setSelected] = useState<CustomerChoice | null>();
  const defaultCustomers = useStoreData<CustomerChoice[]>(
    storeId,
    '/customers',
  );
  const value =
    selected === undefined ? (defaultCustomers.data?.[0] ?? null) : selected;
  return [value, setSelected] as const;
}

function contact(customer: CustomerChoice) {
  return [customer.email, customer.phone].filter(Boolean).join(' · ');
}

function choiceLabel(customer: CustomerChoice) {
  return [customer.fullName ?? customer.id, contact(customer)]
    .filter(Boolean)
    .join(' · ');
}

export function CustomerSelect({
  storeId,
  value,
  onChange,
  disabled,
}: {
  storeId: string;
  value: CustomerChoice | null;
  onChange: (customer: CustomerChoice | null) => void;
  disabled?: boolean;
}) {
  const [input, setInput] = useState('');
  const term = value && input === choiceLabel(value) ? '' : input.trim();
  const [search] = useDebouncedValue(term.length >= 2 ? term : '', 250);
  const customers = useStoreData<CustomerChoice[]>(
    storeId,
    '/customers',
    search ? '?' + new URLSearchParams({ search }) : '',
  );
  const current = term === search;
  const loadingDefault = !value && !term && customers.isPending;
  const matches = current ? (customers.data ?? []) : [];
  const selected =
    value && !matches.some(({ id }) => id === value.id) ? [value] : [];
  const options = [...matches, ...selected];

  if (
    customers.error instanceof SellerApiError &&
    customers.error.status === 403
  ) {
    return (
      <TextInput
        label={copy.customerId}
        description={copy.customerSearchForbidden}
        value={value?.id ?? ''}
        onChange={(event) => {
          const id = event.currentTarget.value;
          onChange(id ? { id } : null);
        }}
        inputMode="numeric"
        pattern={idPattern}
        disabled={disabled}
        required
      />
    );
  }

  let emptyMessage: string = copy.customerSearchEmpty;
  if (term.length === 1) emptyMessage = copy.customerSearchMinimum;
  else if (!current || customers.isPending)
    emptyMessage = copy.customerSearchPending;
  else if (customers.error) emptyMessage = customers.error.message;

  return (
    <Select
      label={copy.customer}
      description={
        loadingDefault ? copy.customerSearchPending : copy.customerSearchHint
      }
      placeholder={copy.customerSearchPlaceholder}
      value={value?.id ?? null}
      onChange={(id) =>
        onChange(options.find((customer) => customer.id === id) ?? null)
      }
      data={options.map((customer) => ({
        value: customer.id,
        label: choiceLabel(customer),
      }))}
      filter={({ options }) =>
        options.filter(
          (option) =>
            'value' in option && matches.some(({ id }) => id === option.value),
        )
      }
      renderOption={({ option }) => {
        const customer = options.find(({ id }) => id === option.value);
        if (!customer) return option.label;
        const details = contact(customer);
        return (
          <Stack
            gap={2}
            miw={0}
          >
            <Text
              size="sm"
              fw={600}
            >
              {customer.fullName}
            </Text>
            {details && (
              <Text
                size="xs"
                c="dimmed"
                className="[overflow-wrap:anywhere]"
              >
                {details}
              </Text>
            )}
          </Stack>
        );
      }}
      searchValue={input}
      onSearchChange={setInput}
      onFocus={(event) => {
        if (value && input === choiceLabel(value)) event.currentTarget.select();
      }}
      nothingFoundMessage={emptyMessage}
      clearButtonProps={{
        'aria-label': copy.clearCustomer,
        'aria-hidden': false,
        tabIndex: 0,
      }}
      maxLength={254}
      searchable
      clearable
      allowDeselect={false}
      disabled={disabled || loadingDefault}
      required
    />
  );
}
