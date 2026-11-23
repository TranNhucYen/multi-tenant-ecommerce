import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

import { accountDetailsSchema } from './register-seller.dto';

export const createAdminSchema = accountDetailsSchema.extend({
  adminRole: z.enum(['manager', 'operator']),
});

export class CreateAdminDto extends createZodDto(createAdminSchema) {}
