import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';

export class StorefrontCatalogQueryDto extends createZodDto(
  z.object({
    categoryId: positiveBigIntIdSchema.optional(),
    beforeId: positiveBigIntIdSchema.optional(),
  }),
) {}
