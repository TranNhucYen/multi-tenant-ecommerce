import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema as id } from '../../authorization/pipes/positive-bigint-id.pipe';

const reason = z.string().trim().min(1).max(2_000);
const beforeId = id.optional();

export class PlatformListQueryDto extends createZodDto(
  z.strictObject({ beforeId }),
) {}

export class PlatformAuditQueryDto extends createZodDto(
  z.strictObject({
    targetType: z.enum(['user', 'store']),
    targetId: id,
    beforeId,
  }),
) {}

export class SetPlatformUserStatusDto extends createZodDto(
  z.strictObject({
    status: z.enum(['active', 'locked']),
    reason,
  }),
) {}

export class SetPlatformStoreStatusDto extends createZodDto(
  z.strictObject({
    status: z.enum(['active', 'suspended']),
    reason,
  }),
) {}
