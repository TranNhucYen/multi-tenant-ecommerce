import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export class UpdateProductPublicationDto extends createZodDto(
  z.strictObject({ isPublished: z.boolean() }),
) {}
