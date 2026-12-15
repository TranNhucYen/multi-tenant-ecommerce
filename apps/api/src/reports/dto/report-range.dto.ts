import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const instant = z.iso
  .datetime({ offset: true })
  .transform((value) => new Date(value));

export class ReportRangeDto extends createZodDto(
  z
    .strictObject({ from: instant, to: instant })
    .refine(({ from, to }) => from < to, {
      path: ['to'],
      message: 'The report end must be after its start',
    }),
) {}
