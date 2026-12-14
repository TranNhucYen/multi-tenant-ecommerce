import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import {
  optionalDocumentCode,
  optionalDocumentCodeReservation,
} from '../../common/document-code.validation';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';
import { isReceivingStopped } from '../purchase-order-note';

const purchaseOrderItemSchema = z.object({
  variantId: positiveBigIntIdSchema,
  variantUnitId: positiveBigIntIdSchema,
  quantity: z.number().int().positive().max(1_000_000),
  unitCost: z.string().regex(/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/),
});

export const createPurchaseOrderSchema = z.object({
  supplierId: positiveBigIntIdSchema,
  code: optionalDocumentCode,
  codeReservation: optionalDocumentCodeReservation,
  note: z.string().trim().max(2000).refine(
    (value) => !isReceivingStopped(value),
    'The note contains a reserved purchase order note marker',
  ).optional(),
  items: z.array(purchaseOrderItemSchema).min(1).max(500)
    .refine((items) => new Set(items.map((item) => item.variantId)).size === items.length, {
      message: 'Each product variant can appear only once',
    }),
});

export class CreatePurchaseOrderDto extends createZodDto(createPurchaseOrderSchema) {}
