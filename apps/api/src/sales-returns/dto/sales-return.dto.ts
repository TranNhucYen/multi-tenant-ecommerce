import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import {
  optionalDocumentCode,
  optionalDocumentCodeReservation,
} from '../../common/document-code.validation';
import { positiveBigIntIdSchema as id } from '../../authorization/pipes/positive-bigint-id.pipe';
import { positiveMoneySchema } from '../../common/money.validation';

const note = z.string().trim().min(1).max(2_000);

export class CreateSalesReturnDto extends createZodDto(
  z.strictObject({
    code: optionalDocumentCode,
    codeReservation: optionalDocumentCodeReservation,
    reason: note,
    items: z
      .array(
        z.strictObject({
          orderItemId: id,
          quantity: z.number().int().min(1).max(2_147_483_647),
          restock: z.boolean(),
        }),
      )
      .min(1)
      .max(100)
      .refine(
        (items) =>
          new Set(items.map(({ orderItemId }) => orderItemId)).size ===
          items.length,
        'Each order item can appear only once',
      ),
  }),
) {}

export class CompleteSalesReturnDto extends createZodDto(
  z.strictObject({ shippingRefundReason: note.optional() }),
) {}

export class RecordSalesReturnRefundDto extends createZodDto(
  z.strictObject({
    requestId: z.uuid().transform((value) => value.toLowerCase()),
    paymentMethodId: id,
    amount: positiveMoneySchema,
    evidence: note,
  }),
) {}
