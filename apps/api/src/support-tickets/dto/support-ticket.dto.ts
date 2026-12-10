import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema as id } from '../../authorization/pipes/positive-bigint-id.pipe';

const listFilters = {
  beforeId: id.optional(),
  status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
  storeId: id.optional(),
};

export class CreateSupportTicketDto extends createZodDto(
  z.strictObject({
    storeId: id.nullish(),
    subject: z.string().trim().min(1).max(200),
    description: z.string().trim().min(1).max(5000),
  }),
) {}

export class ListSupportTicketsDto extends createZodDto(
  z.strictObject(listFilters),
) {}

export class ListAdminSupportTicketsDto extends createZodDto(
  z.strictObject({
    ...listFilters,
    assignment: z.enum(['mine', 'unassigned']).optional(),
  }),
) {}

export class UpdateSupportTicketStatusDto extends createZodDto(
  z.strictObject({ status: z.enum(['in_progress', 'resolved', 'closed']) }),
) {}
