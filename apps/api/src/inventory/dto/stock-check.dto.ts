import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import {
  optionalDocumentCode,
  optionalDocumentCodeReservation,
} from '../../common/document-code.validation';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';
import { maxStock } from '../stock-lock';

const note = z.string().trim().max(1000).optional();
const countTime = z.iso.datetime({ precision: 3 });

export class CreateStockCheckDto extends createZodDto(
  z.strictObject({
    code: optionalDocumentCode,
    codeReservation: optionalDocumentCodeReservation,
    note,
  }),
) {}

export class ListStockChecksDto extends createZodDto(
  z.object({
    beforeId: positiveBigIntIdSchema.optional(),
    status: z.enum(['draft', 'completed', 'cancelled']).optional(),
  }),
) {}

export class StartStockCountDto extends createZodDto(
  z.strictObject({ restartFrom: countTime.optional() }).default({}),
) {}

export class RecordStockCountDto extends createZodDto(
  z.strictObject({
    startedAt: countTime,
    countedQuantity: z.number().int().min(0).max(maxStock),
    note,
  }),
) {}
