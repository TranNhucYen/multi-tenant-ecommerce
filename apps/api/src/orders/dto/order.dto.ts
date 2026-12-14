import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema as id } from '../../authorization/pipes/positive-bigint-id.pipe';
import {
  moneySchema as money,
  positiveMoneySchema as positiveMoney,
} from '../../common/money.validation';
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

export class QuotePosOrderDto extends createZodDto(
  z.strictObject({ items, codes: checkout.codes }),
) {}

export class AddCartItemDto extends createZodDto(item) {}

export class CheckoutCartDto extends createZodDto(
  z.strictObject(staffCheckout),
) {}

export class StorefrontCheckoutDto extends createZodDto(
  z.strictObject(checkout),
) {}

export class CreateManualOrderDto extends createZodDto(
  z
    .strictObject({
      ...staffCheckout,
      customerId: id,
      items,
      completed: z.boolean().default(false),
      deliveryAddress: z
        .strictObject({
          receiverName: z.string().trim().min(1).max(200),
          receiverPhone: z.string().trim().min(1).max(32),
          address: z.string().trim().min(1).max(600),
        })
        .optional(),
    })
    .refine(
      ({ addressId, deliveryAddress }) => !addressId || !deliveryAddress,
      {
        path: ['deliveryAddress'],
        message: 'Choose a saved address or enter a delivery address',
      },
    ),
) {}

export class CreatePosOrderDto extends createZodDto(
  z.strictObject({
    ...staffCheckout,
    customerId: id.optional(),
    items,
    expectedTotal: money.optional(),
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
    categoryId: id.optional(),
    amount: positiveMoney,
    evidence: note,
  }),
) {}
