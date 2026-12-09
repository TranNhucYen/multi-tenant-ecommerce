import { z } from 'zod';

export const moneySchema = z
  .string()
  .regex(/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/);
export const positiveMoneySchema = moneySchema.refine(
  (value) => /[1-9]/.test(value),
  'Amount must be positive',
);
