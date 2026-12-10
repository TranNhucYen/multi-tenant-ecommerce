import { isIP } from 'node:net';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { isValidHostname, normalizeHostname } from '../storefront.validation';

export class CreateStoreDomainDto extends createZodDto(
  z.strictObject({
    domain: z.string().transform(normalizeHostname).refine(
      (host) => host.includes('.') && !isIP(host) && isValidHostname(host),
      'Enter a valid domain name without a scheme or port',
    ),
    isPrimary: z.boolean().default(false),
  }),
) {}

export class UpdateStoreDomainDto extends createZodDto(
  z.strictObject({ isPrimary: z.boolean() }),
) {}
