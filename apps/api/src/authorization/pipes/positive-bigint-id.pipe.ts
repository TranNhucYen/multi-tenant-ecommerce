import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import { z } from 'zod';

const POSTGRES_BIGINT_MAX = '9223372036854775807';

export const positiveBigIntIdSchema = z
  .string()
  .regex(/^[1-9]\d*$/)
  .refine(
    (value) =>
      value.length < POSTGRES_BIGINT_MAX.length ||
      (value.length === POSTGRES_BIGINT_MAX.length && value <= POSTGRES_BIGINT_MAX),
    'ID exceeds the PostgreSQL BIGINT range',
  );

export function parsePositiveBigIntId(value: unknown, fieldName = 'ID'): bigint {
  const parsed = positiveBigIntIdSchema.safeParse(value);
  if (!parsed.success) {
    throw new BadRequestException(
      `${fieldName} must be a positive integer within the PostgreSQL BIGINT range`,
    );
  }
  return BigInt(parsed.data);
}

@Injectable()
export class ParsePositiveBigIntIdPipe implements PipeTransform<unknown, bigint> {
  constructor(private readonly fieldName = 'ID') {}

  transform(value: unknown): bigint {
    return parsePositiveBigIntId(value, this.fieldName);
  }
}
