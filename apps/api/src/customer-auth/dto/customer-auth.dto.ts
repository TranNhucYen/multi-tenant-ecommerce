import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

const email = z
  .string()
  .trim()
  .max(254)
  .pipe(z.email())
  .transform((value) => value.toLowerCase());
const token = z.string().min(1).max(4096);

export class RegisterCustomerDto extends createZodDto(
  z.strictObject({
    email,
    password: z.string().min(8).max(128),
    fullName: z.string().trim().min(1).max(200),
  }),
) {}

export class LoginCustomerDto extends createZodDto(
  z.strictObject({
    email,
    password: z.string().min(1).max(128),
  }),
) {}

export class RefreshCustomerTokenDto extends createZodDto(
  z.strictObject({ refreshToken: token }),
) {}
