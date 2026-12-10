import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';

export class LowStockQueryDto extends createZodDto(
  z.object({ beforeVariantId: positiveBigIntIdSchema.optional() }),
) {}
