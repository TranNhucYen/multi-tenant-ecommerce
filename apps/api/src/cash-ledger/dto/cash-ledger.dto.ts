import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema as id } from '../../authorization/pipes/positive-bigint-id.pipe';
import { positiveMoneySchema as amount } from '../../common/money.validation';

const requestId = z.uuid().transform((value) => value.toLowerCase());
const note = z.string().trim().min(1).max(2_000);

export class CashLedgerQueryDto extends createZodDto(
  z.strictObject({
    beforeId: id.optional(),
    paymentMethodId: id.optional(),
    categoryId: id.optional(),
    type: z.enum(['receipt', 'payment']).optional(),
  }),
) {}

export class SaveCashCategoryDto extends createZodDto(
  z.strictObject({
    name: z.string().trim().min(1).max(100),
  }),
) {}

export class RecordCashEntryDto extends createZodDto(
  z.strictObject({
    requestId,
    amount,
    note,
    paymentMethodId: id,
    categoryId: id,
    type: z.enum(['receipt', 'payment']),
  }),
) {}

export class ReverseCashEntryDto extends createZodDto(
  z.strictObject({ reason: note }),
) {}

export class TransferCashDto extends createZodDto(
  z
    .strictObject({
      requestId,
      amount,
      note,
      fromPaymentMethodId: id,
      toPaymentMethodId: id,
    })
    .refine((data) => data.fromPaymentMethodId !== data.toPaymentMethodId, {
      message: 'Use a different destination payment method',
      path: ['toPaymentMethodId'],
    }),
) {}
