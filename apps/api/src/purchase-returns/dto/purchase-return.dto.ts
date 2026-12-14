import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import {
  optionalDocumentCode,
  optionalDocumentCodeReservation,
} from '../../common/document-code.validation';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';

const money = z.string().regex(/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/);
const positiveMoney = money.refine((value) => /[1-9]/.test(value), {
  message: 'Amount must be greater than zero',
});

const returnItem = z.strictObject({
  variantId: positiveBigIntIdSchema,
  variantUnitId: positiveBigIntIdSchema,
  quantity: z.number().int().min(1).max(2_147_483_647),
  unitCost: money,
});

export class CreatePurchaseReturnDto extends createZodDto(z.strictObject({
  supplierId: positiveBigIntIdSchema,
  code: optionalDocumentCode,
  codeReservation: optionalDocumentCodeReservation,
  reason: z.string().trim().max(2000).optional(),
  items: z.array(returnItem).min(1).max(100).refine(
    (items) => new Set(items.map((item) => item.variantId)).size === items.length,
    { message: 'Each product variant can appear only once' },
  ),
})) {}

export class RecordPurchaseReturnRefundDto extends createZodDto(z.strictObject({
  paymentMethodId: positiveBigIntIdSchema,
  amount: positiveMoney,
  expectedRefundedAmount: money,
  note: z.string().trim().max(2000).optional(),
})) {}
