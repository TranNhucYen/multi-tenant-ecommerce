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

export class CreatePurchaseInvoiceDto extends createZodDto(z.strictObject({
  purchaseOrderId: positiveBigIntIdSchema,
  code: optionalDocumentCode,
  codeReservation: optionalDocumentCodeReservation,
  supplierInvoiceNo: z.string().trim().min(1).max(100).optional(),
  totalAmount: positiveMoney,
  issuedAt: z.iso.datetime({ offset: true }).optional(),
})) {}

export class RecordPurchasePaymentDto extends createZodDto(z.strictObject({
  paymentMethodId: positiveBigIntIdSchema,
  amount: positiveMoney,
  expectedPaidAmount: money,
  note: z.string().trim().max(2000).optional(),
})) {}
