'use client';

import {
  Radio,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useState } from 'react';
import { orderLabels as copy } from '../labels';
import {
  CustomerAddressSelect,
  useCustomerAddresses,
} from './customer-address-select';

export function ManualDeliveryFields({
  storeId,
  customerId,
  disabled,
}: {
  storeId: string;
  customerId: string;
  disabled: boolean;
}) {
  const addresses = useCustomerAddresses(storeId, customerId);
  const [source, setSource] = useState('saved');
  const hasSaved = Boolean(addresses.data?.length);

  if (addresses.isPending) {
    return (
      <Text
        role="status"
        size="sm"
      >
        {copy.addressLoading}
      </Text>
    );
  }

  return (
    <Stack gap="sm">
      {hasSaved && (
        <Radio.Group
          label={copy.shippingAddress}
          value={source}
          onChange={setSource}
        >
          <SimpleGrid
            cols={{ base: 1, sm: 2 }}
            mt="xs"
          >
            <Radio
              value="saved"
              label={copy.savedDeliveryAddress}
              disabled={disabled}
            />
            <Radio
              value="direct"
              label={copy.directDeliveryAddress}
              disabled={disabled}
            />
          </SimpleGrid>
        </Radio.Group>
      )}
      {hasSaved && source === 'saved' ? (
        <CustomerAddressSelect
          addresses={addresses}
          disabled={disabled}
          required
        />
      ) : (
        <>
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              name="receiverName"
              label={copy.receiverName}
              maxLength={200}
              disabled={disabled}
              required
            />
            <TextInput
              name="receiverPhone"
              label={copy.receiverPhone}
              type="tel"
              maxLength={32}
              disabled={disabled}
              required
            />
          </SimpleGrid>
          <Textarea
            name="deliveryAddress"
            label={copy.shippingAddress}
            maxLength={600}
            disabled={disabled}
            required
          />
        </>
      )}
    </Stack>
  );
}
