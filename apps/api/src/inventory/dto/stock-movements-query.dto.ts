import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';

export class StockMovementsQueryDto extends createZodDto(
  z.object({ beforeId: positiveBigIntIdSchema.optional() }),
) {}
