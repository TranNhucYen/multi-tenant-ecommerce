'use client';

import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Group,
  NumberInput,
  Paper,
  Select,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { SellerPageHeader } from '@/features/seller/components/page-header';
import { SellerScrollArea } from '@/features/seller/components/seller-scroll-area';
import {
  minorAmount,
  moneyPattern,
  promotionCodes,
} from '@/features/orders/api';
import { orderLabels as orderText } from '@/features/orders/labels';
import { promotionLabels } from '@/features/promotions/labels';
import { useRef, useState } from 'react';
import {
  money,
  sellerApi,
  SellerApiError,
  storePage,
  storePath,
} from '@/features/seller/api/client';
import type {
  OrderDetail,
  PaymentMethod,
  PosQuote,
  Product,
} from '@/features/seller/api/types';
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

type CartLine = {
  variantUnitId: string;
  name: string;
  unit: string;
  quantity: number;
};
type Checkout = {
  requestId: string;
  expectedTotal: string;
  items: { variantUnitId: string; quantity: number }[];
  payments: { paymentMethodId: string; amount: string }[];
  codes: string[];
  issueInvoice: boolean;
};
type SplitLine = { id: number; method: string | null; amount: string };

const productsPath = '/products';
const ordersPath = '/orders';
const posPath = '/orders/pos';

export function PosScreen({ storeId }: { storeId: string }) {
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedMethod, setSelectedMethod] = useState<string | null>(null);
  const [codes, setCodes] = useState('');
  const [issueInvoice, setIssueInvoice] = useState(false);
  const [split, setSplit] = useState<SplitLine[]>([]);
  const nextSplitId = useRef(1);
  const addedSplit = useRef<number | undefined>(undefined);
  const [uncertain, setUncertain] = useState<Checkout>();
  const [quoteChanged, setQuoteChanged] = useState(false);
  const submitting = useRef(false);
  const client = useQueryClient();

  const products = useStoreData<Product[]>(storeId, productsPath);
  const methods = useStoreData<PaymentMethod[]>(
    storeId,
    `${posPath}/payment-methods`,
  );
  const availableMethods =
    methods.data?.filter(({ type }) => type !== 'cod') ?? [];
  const method =
    availableMethods.find(({ id }) => id === selectedMethod)?.id ??
    availableMethods.find(({ type }) => type === 'cash')?.id ??
    availableMethods[0]?.id;
  const methodOptions = availableMethods.map(({ id, name }) => ({
    value: id,
    label: name,
  }));
  const itemPayload = cart.map(({ variantUnitId, quantity }) => ({
    variantUnitId,
    quantity,
  }));
  const quote = useMutation({
    mutationFn: (payload: Pick<Checkout, 'items' | 'codes'>) =>
      sellerApi<PosQuote>(
        storePath(storeId, `${posPath}/quote`),
        'POST',
        payload,
      ),
  });
  const sale = useMutation({
    mutationFn: (checkout: Checkout) =>
      sellerApi<OrderDetail>(storePath(storeId, posPath), 'POST', checkout),
    onSuccess: async () => {
      setCart([]);
      setCodes('');
      setSplit([]);
      setIssueInvoice(false);
      setUncertain(undefined);
      setQuoteChanged(false);
      await Promise.all([
        client.invalidateQueries({
          queryKey: storeQueryKey(storeId, productsPath),
        }),
        client.invalidateQueries({
          queryKey: storeQueryKey(storeId, ordersPath),
        }),
      ]);
    },
    onError: (error, checkout) => {
      if (
        !(error instanceof SellerApiError) ||
        error.status === 0 ||
        error.status >= 500 ||
        error.status === 401
      ) {
        setUncertain(checkout);
      } else {
        setUncertain(undefined);
        if (error.status === 409 || error.status === 404) {
          setQuoteChanged(true);
          quote.reset();
          void client.invalidateQueries({
            queryKey: storeQueryKey(storeId, productsPath),
          });
          void client.invalidateQueries({
            queryKey: storeQueryKey(storeId, `${posPath}/payment-methods`),
          });
        }
      }
    },
    onSettled: () => {
      submitting.current = false;
    },
  });

  const busy = sale.isPending || quote.isPending || Boolean(uncertain);
  const term = search.trim().toLowerCase();
  const units = products.data?.flatMap((product) =>
    product.status === 'active'
      ? product.variants.flatMap((variant) =>
          variant.status === 'active'
            ? variant.units
                .filter(({ barcode }) =>
                  [product.name, variant.sku, barcode].some((value) =>
                    value?.toLowerCase().includes(term),
                  ),
                )
                .map((unit) => ({ unit, variant, product }))
            : [],
        )
      : [],
  );

  function changeCart(next: CartLine[]) {
    quote.reset();
    sale.reset();
    setQuoteChanged(false);
    setSplit([]);
    setCart(next);
  }

  function addToCart(line: CartLine) {
    const existing = cart.find(
      (item) => item.variantUnitId === line.variantUnitId,
    );
    if (existing) {
      if (existing.quantity === 2_147_483_647) return;
      changeCart(
        cart.map((item) =>
          item.variantUnitId === line.variantUnitId
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        ),
      );
    } else if (cart.length < 100) {
      changeCart([...cart, line]);
    }
  }

  function checkout(payload: Checkout) {
    if (submitting.current) return;
    submitting.current = true;
    sale.mutate(payload);
  }

  function changeSplit(
    id: number,
    changes: Partial<Pick<SplitLine, 'method' | 'amount'>>,
  ) {
    setSplit((current) =>
      current.map((line) => (line.id === id ? { ...line, ...changes } : line)),
    );
  }

  function appendSplit() {
    const line: SplitLine = {
      id: nextSplitId.current++,
      method: null,
      amount: '',
    };
    addedSplit.current = line.id;
    setSplit((current) => [...current, line]);
  }

  const total = quote.data?.totalAmount;
  const freeOrder = total !== undefined && minorAmount(total) === 0n;
  const splitTotal = split.reduce(
    (sum, { amount }) => sum + (minorAmount(amount) ?? 0n),
    0n,
  );
  const validSplit =
    split.length >= 2 &&
    split.every(
      (line) =>
        methodOptions.some(({ value }) => value === line.method) &&
        (minorAmount(line.amount) ?? 0n) > 0n,
    ) &&
    new Set(split.map((line) => line.method)).size === split.length &&
    total !== undefined &&
    minorAmount(total) === splitTotal;
  const canConfirm = freeOrder || (split.length ? validSplit : Boolean(method));

  function confirm() {
    if (total === undefined || !canConfirm) return;
    const payments = freeOrder
      ? []
      : split.length
        ? split.map((line) => ({
            paymentMethodId: line.method!,
            amount: line.amount,
          }))
        : [{ paymentMethodId: method!, amount: total }];
    checkout({
      requestId: crypto.randomUUID(),
      expectedTotal: total,
      items: itemPayload,
      payments,
      codes: promotionCodes(codes),
      issueInvoice,
    });
  }

  return (
    <Stack gap="md">
      <SellerPageHeader title={labels.pos}>
        {cart.length > 0 && (
          <Button
            component="a"
            href="#pos-cart"
            variant="light"
            mih={44}
            className="lg:hidden"
          >
            {labels.viewCart}
          </Button>
        )}
      </SellerPageHeader>
      {sale.data && (
        <Alert
          color="teal"
          title={labels.salesSuccess}
        >
          <Group justify="space-between">
            <Text>
              {sale.data.code} · {labels.received}{' '}
              {money(sale.data.totalAmount)}
            </Text>
            <Button
              component={Link}
              href={storePage(storeId, `orders/${sale.data.id}`)}
              variant="light"
            >
              {labels.viewOrder}
            </Button>
          </Group>
        </Alert>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,34%)]">
        <Paper
          withBorder
          className="min-w-0"
        >
          <div className="border-b border-slate-200 p-4">
            <TextInput
              label={labels.searchProducts}
              placeholder={labels.posSearch}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
          </div>
          <div className="max-h-[36dvh] overflow-auto lg:max-h-[calc(100dvh-14rem)]">
            <ErrorNotice error={products.error} />
            {products.isPending && <Pending />}
            {units?.length === 0 && (
              <div className="px-4">
                <Empty>{search ? labels.noMatches : labels.empty}</Empty>
              </div>
            )}
            {units?.map(({ product, variant, unit }) => (
              <Group
                key={unit.id}
                justify="space-between"
                wrap="nowrap"
                gap="xs"
                px="md"
                py="sm"
                className="border-b border-slate-100 last:border-b-0"
              >
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <Text
                    size="sm"
                    fw={650}
                  >
                    {product.name}
                    {variant.name === labels.defaultVariant
                      ? ''
                      : ` · ${variant.name}`}
                  </Text>
                  <Text
                    size="xs"
                    c="dimmed"
                  >
                    {variant.sku} · {unit.name} · {labels.stock}{' '}
                    {variant.inventory}{' '}
                    {variant.units.find(({ isBase }) => isBase)?.name}
                  </Text>
                </div>
                <Stack
                  gap={4}
                  align="end"
                  className="shrink-0 sm:flex-row sm:items-center sm:gap-3"
                >
                  <Text
                    size="sm"
                    fw={650}
                    className="tabular-nums"
                  >
                    {money(unit.price)}
                  </Text>
                  <Button
                    size="sm"
                    mih={44}
                    variant="light"
                    disabled={busy || variant.inventory < unit.conversionRate}
                    onClick={() =>
                      addToCart({
                        variantUnitId: unit.id,
                        name: product.name,
                        unit: unit.name,
                        quantity: 1,
                      })
                    }
                  >
                    {labels.add}
                  </Button>
                </Stack>
              </Group>
            ))}
          </div>
        </Paper>
        <Paper
          id="pos-cart"
          tabIndex={-1}
          withBorder
          className="min-w-0 lg:sticky lg:top-[calc(var(--app-shell-header-offset,0px)+1rem)]"
        >
          <Group
            justify="space-between"
            p="md"
            className="border-b border-slate-200"
          >
            <Stack gap={2}>
              <Title
                order={2}
                fz="lg"
              >
                {labels.cart}
              </Title>
              <Text
                role="status"
                c="gray.7"
                size="xs"
              >
                {labels.cartLines(cart.length)}
              </Text>
            </Stack>
            <Badge variant="light">{labels.walkIn}</Badge>
          </Group>
          <Stack
            gap="sm"
            p="md"
          >
            <div className="max-h-[36dvh] divide-y divide-slate-100 overflow-auto">
              {cart.length === 0 && <Empty>{labels.emptyCart}</Empty>}
              {cart.map((item) => (
                <Group
                  key={item.variantUnitId}
                  align="center"
                  justify="space-between"
                  gap="xs"
                  py="xs"
                >
                  <div>
                    <Text
                      size="sm"
                      fw={600}
                      className="[overflow-wrap:anywhere]"
                    >
                      {item.name}
                    </Text>
                    <Text
                      size="xs"
                      c="dimmed"
                    >
                      {item.unit}
                    </Text>
                  </div>
                  <Group
                    align="end"
                    gap="xs"
                  >
                    <NumberInput
                      aria-label={labels.quantity}
                      size="xs"
                      value={item.quantity}
                      w={72}
                      min={1}
                      max={2_147_483_647}
                      allowDecimal={false}
                      allowNegative={false}
                      disabled={busy}
                      classNames={{ input: 'max-lg:min-h-11' }}
                      onChange={(quantity) => {
                        if (
                          typeof quantity !== 'number' ||
                          !Number.isInteger(quantity) ||
                          quantity < 1 ||
                          quantity > 2_147_483_647
                        )
                          return;
                        changeCart(
                          cart.map((line) =>
                            line.variantUnitId === item.variantUnitId
                              ? { ...line, quantity }
                              : line,
                          ),
                        );
                      }}
                    />
                    <Button
                      color="red"
                      variant="subtle"
                      size="compact-sm"
                      disabled={busy}
                      className="max-lg:min-h-11"
                      onClick={() =>
                        changeCart(
                          cart.filter(
                            (line) => line.variantUnitId !== item.variantUnitId,
                          ),
                        )
                      }
                    >
                      {labels.remove}
                    </Button>
                  </Group>
                </Group>
              ))}
            </div>
            <ErrorNotice error={methods.error ?? quote.error ?? sale.error} />
            {quoteChanged && (
              <Alert color="yellow">{labels.quoteChanged}</Alert>
            )}
            {methods.isSuccess && availableMethods.length === 0 && (
              <Alert color="yellow">
                <Stack gap="xs">
                  <Text>{labels.paymentMissing}</Text>
                  <Button
                    component={Link}
                    href={storePage(storeId, 'settings/payment-methods')}
                    variant="light"
                  >
                    {labels.configurePayment}
                  </Button>
                </Stack>
              </Alert>
            )}
            {cart.length > 0 && (
              <TextInput
                label={promotionLabels.codeInput}
                description={promotionLabels.codesHint}
                value={codes}
                disabled={busy}
                onChange={(event) => {
                  setCodes(event.currentTarget.value);
                  quote.reset();
                  sale.reset();
                  setSplit([]);
                }}
              />
            )}
            {!quote.data && (
              <Button
                mih={44}
                disabled={cart.length === 0 || busy}
                loading={quote.isPending}
                onClick={() => {
                  setQuoteChanged(false);
                  sale.reset();
                  quote.mutate({
                    items: itemPayload,
                    codes: promotionCodes(codes),
                  });
                }}
              >
                {labels.review}
              </Button>
            )}
            {quote.data && cart.length > 0 && (
              <Stack gap="sm">
                <Stack
                  gap={6}
                  p="sm"
                  className="rounded-sm bg-slate-50"
                >
                  <Group justify="space-between">
                    <Text size="sm">{labels.subtotal}</Text>
                    <Text size="sm">{money(quote.data.subtotal)}</Text>
                  </Group>
                  <Group justify="space-between">
                    <Text size="sm">{labels.discount}</Text>
                    <Text size="sm">{money(quote.data.discountAmount)}</Text>
                  </Group>
                  <Group
                    justify="space-between"
                    pt="xs"
                    className="border-t border-slate-200"
                  >
                    <Text fw={650}>{labels.amountDue}</Text>
                    <Text
                      size="lg"
                      fw={750}
                      className="tabular-nums"
                    >
                      {money(quote.data.totalAmount)} {quote.data.currencyCode}
                    </Text>
                  </Group>
                </Stack>
                {!freeOrder &&
                  (split.length ? (
                    <Stack gap="xs">
                      <Text
                        size="xs"
                        c="dimmed"
                      >
                        {orderText.splitHint}
                      </Text>
                      <SellerScrollArea
                        label={orderText.split}
                        maxHeight="min(20rem, 42dvh)"
                      >
                        <Stack gap="sm">
                          {split.map((line) => (
                            <Stack
                              key={line.id}
                              gap={4}
                              ref={(row) => {
                                if (row && addedSplit.current === line.id) {
                                  row.scrollIntoView({ block: 'nearest' });
                                  addedSplit.current = undefined;
                                }
                              }}
                            >
                              <Select
                                label={labels.paymentMethods}
                                value={line.method}
                                data={methodOptions}
                                disabled={busy}
                                onChange={(value) =>
                                  changeSplit(line.id, { method: value })
                                }
                              />
                              <Group align="end">
                                <TextInput
                                  label={orderText.amount}
                                  inputMode="decimal"
                                  pattern={moneyPattern}
                                  value={line.amount}
                                  disabled={busy}
                                  flex={1}
                                  onChange={(event) =>
                                    changeSplit(line.id, {
                                      amount: event.currentTarget.value,
                                    })
                                  }
                                />
                                {split.length > 2 && (
                                  <Button
                                    variant="subtle"
                                    color="red"
                                    disabled={busy}
                                    onClick={() =>
                                      setSplit(
                                        split.filter(
                                          ({ id }) => id !== line.id,
                                        ),
                                      )
                                    }
                                  >
                                    {labels.remove}
                                  </Button>
                                )}
                              </Group>
                            </Stack>
                          ))}
                        </Stack>
                      </SellerScrollArea>
                      <Group gap="xs">
                        <Button
                          size="xs"
                          variant="light"
                          disabled={
                            busy ||
                            split.length >= Math.min(20, methodOptions.length)
                          }
                          onClick={appendSplit}
                        >
                          {orderText.addPayment}
                        </Button>
                        <Button
                          size="xs"
                          variant="subtle"
                          disabled={busy}
                          onClick={() => setSplit([])}
                        >
                          {orderText.single}
                        </Button>
                      </Group>
                    </Stack>
                  ) : (
                    <>
                      <Select
                        label={labels.paymentMethods}
                        value={method ?? null}
                        onChange={setSelectedMethod}
                        data={methodOptions}
                        allowDeselect={false}
                        disabled={busy}
                      />
                      {methodOptions.length > 1 && (
                        <Button
                          size="xs"
                          variant="subtle"
                          disabled={busy}
                          onClick={() => {
                            const other = methodOptions.find(
                              ({ value }) => value !== method,
                            );
                            setSplit([
                              {
                                id: nextSplitId.current++,
                                method: method ?? null,
                                amount: '',
                              },
                              {
                                id: nextSplitId.current++,
                                method: other?.value ?? null,
                                amount: '',
                              },
                            ]);
                          }}
                        >
                          {orderText.split}
                        </Button>
                      )}
                    </>
                  ))}
                <Checkbox
                  label={orderText.issueInvoice}
                  checked={issueInvoice}
                  disabled={busy}
                  onChange={(event) =>
                    setIssueInvoice(event.currentTarget.checked)
                  }
                />
                {uncertain && (
                  <Alert color="yellow">{labels.uncertainOrder}</Alert>
                )}
                <Button
                  mih={44}
                  loading={sale.isPending}
                  disabled={!uncertain && !canConfirm}
                  onClick={() => (uncertain ? checkout(uncertain) : confirm())}
                >
                  {uncertain
                    ? labels.retryOrder
                    : freeOrder
                      ? labels.confirmFreeOrder
                      : !split.length &&
                          availableMethods.some(
                            ({ id, type }) => id === method && type === 'cash',
                          )
                        ? labels.confirmPayment
                        : orderText.confirmCollection}
                </Button>
              </Stack>
            )}
          </Stack>
        </Paper>
      </div>
    </Stack>
  );
}
