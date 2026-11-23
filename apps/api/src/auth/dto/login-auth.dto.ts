import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const loginAuthSchema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export class LoginAuthDto extends createZodDto(loginAuthSchema) {}
