import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema as id } from '../../authorization/pipes/positive-bigint-id.pipe';

const money = z.string().regex(/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/);
const positiveMoney = money.refine(
  (value) => /[1-9]/.test(value),
  'Amount must be positive',
);
const note = z.string().trim().min(1).max(2000);
const item = z.strictObject({
  variantUnitId: id,
  quantity: z.number().int().min(1).max(2_147_483_647),
});

const items = z
  .array(item)
  .min(1)
  .max(100)
  .refine(
    (lines) =>
      new Set(lines.map((line) => line.variantUnitId)).size === lines.length,
    'Each selling unit can appear only once',
  );

const checkout = {
  requestId: z.uuid().transform((value) => value.toLowerCase()),
  codes: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(100)
        .transform((value) => value.toUpperCase()),
    )
    .max(20)
    .default([]),
  addressId: id.optional(),
  note: note.optional(),
};

const staffCheckout = { ...checkout, shippingFee: money.default('0') };

export class AddCartItemDto extends createZodDto(item) {}

export class CheckoutCartDto extends createZodDto(
  z.strictObject(staffCheckout),
) {}

export class StorefrontCheckoutDto extends createZodDto(
  z.strictObject(checkout),
) {}

export class CreateManualOrderDto extends createZodDto(
  z.strictObject({
    ...staffCheckout,
    customerId: id,
    items,
    completed: z.boolean().default(false),
  }),
) {}

export class CreatePosOrderDto extends createZodDto(
  z.strictObject({
    ...staffCheckout,
    customerId: id.optional(),
    items,
    payments: z
      .array(
        z.strictObject({
          paymentMethodId: id,
          amount: money.refine(
            (value) => /[1-9]/.test(value),
            'Payment must be positive',
          ),
        }),
      )
      .max(20),
    issueInvoice: z.boolean().default(false),
  }),
) {}

export class UpdateOrderStatusDto extends createZodDto(
  z.strictObject({
    status: z.enum(['confirmed', 'processing', 'completed']),
    note: note.optional(),
  }),
) {}

export class CancelOrderDto extends createZodDto(
  z.strictObject({
    reason: note,
    stockRecovered: z.boolean(),
  }),
) {}

export class RecordCancellationRefundDto extends createZodDto(
  z.strictObject({
    requestId: checkout.requestId,
    paymentMethodId: id,
    amount: positiveMoney,
    evidence: note,
  }),
) {}
