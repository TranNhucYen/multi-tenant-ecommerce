'use client';

import {
  Alert,
  Button,
  Group,
  Paper,
  Radio,
  Select,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode, type SubmitEvent } from 'react';
import {
  money,
  sellerApi,
  storePage,
  storePath,
} from '@/features/seller/api/client';
import type { OrderDetail, Product } from '@/features/seller/api/types';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerScrollArea } from '@/features/seller/components/seller-scroll-area';
import {
  Empty,
  ErrorNotice,
  Pending,
} from '@/features/seller/components/states';
import { sellerLabels as labels } from '@/features/seller/constants/labels';
import {
  storeQueryKey,
  useStoreData,
} from '@/features/seller/hooks/use-store-data';
import { promotionLabels } from '@/features/promotions/labels';
import {
  moneyPattern,
  promotionCodes,
  readField,
  type OrderLineInput,
} from '../api';
import { useOrderRequest } from '../hooks/use-order-request';
import { orderLabels as orderText } from '../labels';
import {
  CustomerAddressSelect,
  useCustomerAddresses,
} from './customer-address-select';
import {
  CustomerSelect,
  useCustomerChoice,
  type CustomerChoice,
} from './customer-select';
import { ManualDeliveryFields } from './manual-delivery-fields';

type CheckoutFields = {
  codes: string[];
  addressId?: string;
  shippingFee?: string;
  note?: string;
};
type ManualOrder = CheckoutFields & {
  customerId: string;
  deliveryAddress?: {
    receiverName: string;
    receiverPhone: string;
    address: string;
  };
  completed: boolean;
  items: OrderLineInput[];
};
type CartItem = OrderLineInput & {
  productName: string;
  variantName: string;
  unitName: string;
  unitPrice: string;
  available: boolean;
};

function useOpenCreatedOrder(storeId: string, cartPath?: string) {
  const router = useRouter();
  const client = useQueryClient();
  return async (order: OrderDetail) => {
    const paths = ['/orders', '/products', ...(cartPath ? [cartPath] : [])];
    await Promise.all(
      paths.map((path) =>
        client.invalidateQueries({ queryKey: storeQueryKey(storeId, path) }),
      ),
    );
    router.push(storePage(storeId, `orders/${order.id}`));
  };
}

function readCheckout(data: FormData): CheckoutFields {
  return {
    codes: promotionCodes(readField(data, 'codes')),
    addressId: readField(data, 'addressId') || undefined,
    shippingFee: readField(data, 'shippingFee') || undefined,
    note: readField(data, 'note') || undefined,
  };
}

function UnitFields({
  products,
  suffix = '',
  online = false,
}: {
  products: Product[];
  suffix?: string;
  online?: boolean;
}) {
  const units = products
    .filter(
      (product) =>
        product.status === 'active' && (!online || product.isPublished),
    )
    .flatMap((product) =>
      product.variants
        .filter(({ status }) => status === 'active')
        .flatMap((variant) =>
          variant.units.map((unit) => ({
            value: unit.id,
            label: `${product.name} · ${variant.sku} · ${unit.name}`,
          })),
        ),
    );
  return (
    <Group
      grow
      align="end"
    >
      <Select
        name={`unit${suffix}`}
        label={orderText.chooseUnit}
        data={units}
        searchable
        required
      />
      <TextInput
        type="number"
        name={`quantity${suffix}`}
        label={labels.quantity}
        defaultValue="1"
        min={1}
        max={2_147_483_647}
        step={1}
        required
      />
    </Group>
  );
}

function ShippingFeeInput({ disabled }: { disabled?: boolean }) {
  return (
    <TextInput
      name="shippingFee"
      label={orderText.shippingFee}
      inputMode="decimal"
      pattern={moneyPattern}
      disabled={disabled}
    />
  );
}

function CheckoutNotes() {
  return (
    <>
      <TextInput
        name="codes"
        label={promotionLabels.codeInput}
        description={promotionLabels.codesHint}
      />
      <Textarea
        name="note"
        label={labels.note}
        maxLength={2000}
      />
    </>
  );
}

function EntryPage({
  title,
  storeId,
  children,
}: {
  title: string;
  storeId: string;
  children: ReactNode;
}) {
  return (
    <Stack
      gap="md"
      maw={920}
      mx="auto"
    >
      <SellerPageHeader title={title}>
        <Button
          component={Link}
          href={storePage(storeId, 'orders')}
          variant="subtle"
        >
          {labels.back}
        </Button>
      </SellerPageHeader>
      {children}
    </Stack>
  );
}

export function ManualOrderScreen({ storeId }: { storeId: string }) {
  const products = useStoreData<Product[]>(storeId, '/products');
  const openOrder = useOpenCreatedOrder(storeId);
  const request = useOrderRequest<ManualOrder, OrderDetail>(
    storeId,
    '/orders/manual',
    openOrder,
  );
  const [customer, setCustomer] = useCustomerChoice(storeId);
  const [rows, setRows] = useState([0]);
  const nextRow = useRef(1);
  const addedRow = useRef<number | undefined>(undefined);
  const [invalid, setInvalid] = useState(false);
  const [fulfillment, setFulfillment] = useState('pickup');
  const [invalidDelivery, setInvalidDelivery] = useState(false);
  const locked = request.pending || request.uncertain;

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customer || locked) return;
    const data = new FormData(event.currentTarget);
    const items = rows.map((id) => ({
      variantUnitId: readField(data, `unit${id}`),
      quantity: Number(readField(data, `quantity${id}`)),
    }));
    const valid =
      items.every(
        ({ variantUnitId, quantity }) =>
          variantUnitId && Number.isSafeInteger(quantity) && quantity > 0,
      ) &&
      new Set(items.map(({ variantUnitId }) => variantUnitId)).size ===
        items.length;
    setInvalid(!valid);
    if (!valid) return;
    const checkout = readCheckout(data);
    const deliveryAddress =
      fulfillment === 'delivery' && !checkout.addressId
        ? {
            receiverName: readField(data, 'receiverName'),
            receiverPhone: readField(data, 'receiverPhone'),
            address: readField(data, 'deliveryAddress'),
          }
        : undefined;
    const missingDelivery = Boolean(
      deliveryAddress && Object.values(deliveryAddress).some((value) => !value),
    );
    setInvalidDelivery(missingDelivery);
    if (missingDelivery) return;
    request.submit({
      ...checkout,
      customerId: customer.id,
      deliveryAddress,
      completed: readField(data, 'completion') === 'completed',
      items,
    });
  }

  return (
    <EntryPage
      title={orderText.newOrder}
      storeId={storeId}
    >
      <Paper
        withBorder
        p="md"
      >
        <form onSubmit={submit}>
          <Stack>
            <CustomerSelect
              storeId={storeId}
              value={customer}
              onChange={(next) => {
                setCustomer(next);
                setInvalidDelivery(false);
              }}
              disabled={locked}
            />
            <Title
              order={2}
              fz="lg"
            >
              {orderText.orderLines}
            </Title>
            <ErrorNotice error={products.error} />
            {products.isPending && <Pending />}
            <SellerScrollArea
              label={orderText.orderLines}
              maxHeight="min(27rem, 48dvh)"
            >
              <Stack gap="sm">
                {rows.map((id) => (
                  <Group
                    key={id}
                    align="end"
                    ref={(row) => {
                      if (row && addedRow.current === id) {
                        row.scrollIntoView({ block: 'nearest' });
                        addedRow.current = undefined;
                      }
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <UnitFields
                        products={products.data ?? []}
                        suffix={String(id)}
                      />
                    </div>
                    {rows.length > 1 && (
                      <Button
                        variant="subtle"
                        color="red"
                        disabled={request.pending || request.uncertain}
                        onClick={() =>
                          setRows(rows.filter((row) => row !== id))
                        }
                      >
                        {labels.remove}
                      </Button>
                    )}
                  </Group>
                ))}
              </Stack>
            </SellerScrollArea>
            {invalid && (
              <Alert
                color="red"
                role="alert"
              >
                {orderText.invalidLines}
              </Alert>
            )}
            <Button
              variant="light"
              disabled={
                rows.length >= 100 || request.pending || request.uncertain
              }
              onClick={() => {
                const id = nextRow.current++;
                addedRow.current = id;
                setRows((current) => [...current, id]);
              }}
            >
              {orderText.addLine}
            </Button>
            <Radio.Group
              label={orderText.fulfillment}
              value={fulfillment}
              onChange={(next) => {
                setFulfillment(next);
                setInvalidDelivery(false);
              }}
            >
              <SimpleGrid
                cols={{ base: 1, sm: 2 }}
                mt="xs"
              >
                <Radio
                  value="pickup"
                  label={orderText.pickup}
                  disabled={locked}
                />
                <Radio
                  value="delivery"
                  label={orderText.delivery}
                  disabled={locked}
                />
              </SimpleGrid>
            </Radio.Group>
            {fulfillment === 'delivery' && customer && (
              <Stack
                gap="sm"
                onChange={() => setInvalidDelivery(false)}
              >
                <ManualDeliveryFields
                  key={customer.id}
                  storeId={storeId}
                  customerId={customer.id}
                  disabled={locked}
                />
                <ShippingFeeInput disabled={locked} />
              </Stack>
            )}
            {invalidDelivery && (
              <Alert
                color="red"
                role="alert"
              >
                {orderText.invalidDelivery}
              </Alert>
            )}
            <CheckoutNotes />
            <Radio.Group
              name="completion"
              label={orderText.initialStatus}
              defaultValue="open"
              disabled={request.pending || request.uncertain}
            >
              <SimpleGrid
                cols={{ base: 1, sm: 2 }}
                mt="xs"
              >
                <Radio
                  value="open"
                  label={orderText.processLater}
                  description={orderText.processLaterHint}
                  p="sm"
                  className="rounded-md border border-slate-200 data-checked:border-teal-600 data-checked:bg-teal-50"
                />
                <Radio
                  value="completed"
                  label={orderText.completeNow}
                  description={orderText.completeNowHint}
                  p="sm"
                  className="rounded-md border border-slate-200 data-checked:border-teal-600 data-checked:bg-teal-50"
                />
              </SimpleGrid>
            </Radio.Group>
            <ErrorNotice error={request.error} />
            {request.uncertain ? (
              <>
                <Alert color="yellow">{orderText.uncertain}</Alert>
                <Button onClick={request.retry}>{orderText.retry}</Button>
              </>
            ) : (
              <Button
                type="submit"
                disabled={!customer}
                loading={request.pending}
              >
                {orderText.newOrder}
              </Button>
            )}
          </Stack>
        </form>
      </Paper>
    </EntryPage>
  );
}

export function CustomerCartScreen({ storeId }: { storeId: string }) {
  const [customer, setCustomer] = useCustomerChoice(storeId);
  const [openedCustomer, setOpenedCustomer] = useState<CustomerChoice | null>(
    null,
  );
  return (
    <EntryPage
      title={orderText.customerCart}
      storeId={storeId}
    >
      <Paper
        withBorder
        p="md"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (customer) setOpenedCustomer(customer);
          }}
        >
          <Stack>
            <CustomerSelect
              storeId={storeId}
              value={customer}
              onChange={(next) => {
                setCustomer(next);
                if (next?.id !== openedCustomer?.id) setOpenedCustomer(null);
              }}
            />
            <Button
              type="submit"
              disabled={!customer}
              w="fit-content"
            >
              {orderText.loadCart}
            </Button>
          </Stack>
        </form>
      </Paper>
      {openedCustomer && (
        <CustomerCart
          key={openedCustomer.id}
          storeId={storeId}
          customer={openedCustomer}
        />
      )}
    </EntryPage>
  );
}

function CustomerCart({
  storeId,
  customer,
}: {
  storeId: string;
  customer: CustomerChoice;
}) {
  const { id: customerId, fullName } = customer;
  const cartPath = `/customers/${customerId}/cart`;
  const client = useQueryClient();
  const cart = useStoreData<CartItem[]>(storeId, cartPath);
  const products = useStoreData<Product[]>(storeId, '/products');
  const openOrder = useOpenCreatedOrder(storeId, cartPath);
  const request = useOrderRequest<CheckoutFields, OrderDetail>(
    storeId,
    `${cartPath}/checkout`,
    openOrder,
  );
  const change = useMutation({
    mutationFn: ({
      remove,
      item,
    }: {
      remove?: string;
      item?: OrderLineInput;
    }) =>
      remove
        ? sellerApi(storePath(storeId, `${cartPath}/items/${remove}`), 'DELETE')
        : sellerApi(storePath(storeId, `${cartPath}/items`), 'POST', item),
    onSettled: () =>
      client.invalidateQueries({ queryKey: storeQueryKey(storeId, cartPath) }),
  });
  const locked = change.isPending || request.pending || request.uncertain;
  return (
    <Paper
      withBorder
      p="md"
    >
      <Stack>
        <Title
          order={2}
          fz="lg"
        >
          {fullName ?? orderText.customerId + ' ' + customerId}
        </Title>
        <ErrorNotice error={cart.error ?? products.error ?? change.error} />
        {cart.isPending && <Pending />}
        {cart.data?.length === 0 && <Empty />}
        {cart.data && cart.data.length > 0 && (
          <SellerScrollArea
            label={orderText.customerCart}
            maxHeight="min(24rem, 42dvh)"
          >
            <Stack gap="sm">
              {cart.data.map((item) => (
                <Group
                  key={item.variantUnitId}
                  justify="space-between"
                >
                  <div>
                    <Text fw={600}>
                      {item.productName} · {item.variantName}
                    </Text>
                    <Text size="sm">
                      {item.quantity} {item.unitName} × {money(item.unitPrice)}
                    </Text>
                    {!item.available && (
                      <Text
                        size="xs"
                        c="red.8"
                      >
                        {orderText.unavailableItem}
                      </Text>
                    )}
                  </div>
                  <Button
                    color="red"
                    variant="subtle"
                    disabled={locked}
                    onClick={() =>
                      change.mutate({ remove: item.variantUnitId })
                    }
                  >
                    {labels.remove}
                  </Button>
                </Group>
              ))}
            </Stack>
          </SellerScrollArea>
        )}
        {cart.isSuccess && products.isSuccess && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (locked) return;
              const fields = new FormData(event.currentTarget);
              const variantUnitId = readField(fields, 'unit');
              const quantity = Number(readField(fields, 'quantity'));
              if (
                variantUnitId &&
                Number.isSafeInteger(quantity) &&
                quantity > 0
              ) {
                change.mutate({ item: { variantUnitId, quantity } });
              }
            }}
          >
            <Stack gap="xs">
              <UnitFields
                products={products.data}
                online
              />
              <Button
                type="submit"
                variant="light"
                disabled={locked}
              >
                {labels.add}
              </Button>
            </Stack>
          </form>
        )}
        {(request.uncertain || (cart.data && cart.data.length > 0)) && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!locked)
                request.submit(readCheckout(new FormData(event.currentTarget)));
            }}
          >
            <Stack>
              <CartDeliveryFields
                storeId={storeId}
                customerId={customerId}
                disabled={locked}
              />
              <CheckoutNotes />
              <ErrorNotice error={request.error} />
              {request.uncertain ? (
                <>
                  <Alert color="yellow">{orderText.uncertain}</Alert>
                  <Button onClick={request.retry}>{orderText.retry}</Button>
                </>
              ) : (
                <Button
                  type="submit"
                  loading={request.pending}
                  disabled={
                    change.isPending ||
                    !cart.data?.length ||
                    cart.data.some((item) => !item.available)
                  }
                >
                  {orderText.checkout}
                </Button>
              )}
            </Stack>
          </form>
        )}
      </Stack>
    </Paper>
  );
}

function CartDeliveryFields({
  storeId,
  customerId,
  disabled,
}: {
  storeId: string;
  customerId: string;
  disabled: boolean;
}) {
  const addresses = useCustomerAddresses(storeId, customerId);
  return (
    <SimpleGrid cols={{ base: 1, sm: 2 }}>
      <CustomerAddressSelect
        addresses={addresses}
        disabled={disabled}
      />
      <ShippingFeeInput />
    </SimpleGrid>
  );
}
