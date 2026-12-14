'use client';

import { Select } from '@mantine/core';
import { useStoreData } from '@/features/seller/hooks/use-store-data';
import { orderLabels as copy } from '../labels';

type CustomerAddress = {
  id: string;
  receiverName: string;
  receiverPhone: string;
  addressLine: string;
  ward: string;
  district: string;
  province: string;
  isDefault: boolean;
};

function normalizeSearch(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .trim();
}

function addressLabel(address: CustomerAddress) {
  const { receiverName, receiverPhone, addressLine, ward, district, province } =
    address;
  const location = [addressLine, ward, district, province].join(', ');
  return [receiverName, receiverPhone, location].join(' · ');
}

export function useCustomerAddresses(storeId: string, customerId: string) {
  return useStoreData<CustomerAddress[]>(
    storeId,
    `/customers/${customerId}/addresses`,
  );
}

export function CustomerAddressSelect({
  addresses,
  disabled,
  required,
}: {
  addresses: ReturnType<typeof useCustomerAddresses>;
  disabled?: boolean;
  required?: boolean;
}) {
  const options = (addresses.data ?? []).map((address) => ({
    value: address.id,
    label: addressLabel(address),
  }));
  const addressById = new Map(
    (addresses.data ?? []).map((address) => [address.id, address]),
  );
  let placeholder: string = copy.addressSearch;
  if (addresses.isPending) placeholder = copy.addressLoading;
  else if (addresses.isSuccess && !options.length)
    placeholder = copy.addressEmpty;

  return (
    <Select
      name="addressId"
      label={copy.shippingAddress}
      placeholder={placeholder}
      error={addresses.error?.message}
      data={options}
      searchable
      clearable
      required={required}
      clearButtonProps={{ 'aria-label': copy.clearAddress }}
      disabled={disabled || !options.length}
      filter={({ options, search }) => {
        const terms = normalizeSearch(search).split(/\s+/);
        return options.filter((option) => {
          if (!('value' in option)) return false;
          const address = addressById.get(option.value);
          const label = normalizeSearch(option.label);
          const phone = address?.receiverPhone.replace(/\D/g, '') ?? '';
          return terms.every(
            (term) =>
              label.includes(term) ||
              (/^\d+$/.test(term) && phone.includes(term)),
          );
        });
      }}
      renderOption={({ option }) =>
        addressById.get(option.value)?.isDefault
          ? `${option.label} · ${copy.defaultAddress}`
          : option.label
      }
      nothingFoundMessage={copy.addressSearchEmpty}
    />
  );
}
