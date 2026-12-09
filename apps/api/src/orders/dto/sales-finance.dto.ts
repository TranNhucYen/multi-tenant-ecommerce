import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';
import { positiveMoneySchema } from '../../common/money.validation';

export class RecordOrderPaymentDto extends createZodDto(
  z.strictObject({
    requestId: z.uuid().transform((value) => value.toLowerCase()),
    paymentMethodId: positiveBigIntIdSchema,
    amount: positiveMoneySchema,
    evidence: z.string().trim().min(1).max(2_000),
  }),
) {}
