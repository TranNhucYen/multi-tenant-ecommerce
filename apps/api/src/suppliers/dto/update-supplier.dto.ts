import { createZodDto } from 'nestjs-zod';
import { createSupplierSchema } from './create-supplier.dto';

const fields = createSupplierSchema.shape;

export class UpdateSupplierDto extends createZodDto(
  createSupplierSchema
    .extend({
      name: fields.name.optional(),
      phone: fields.phone.nullable(),
      email: fields.email.nullable(),
      address: fields.address.nullable(),
      taxCode: fields.taxCode.nullable(),
      note: fields.note.nullable(),
    })
    .strict()
    .refine(
      (updates) => Object.keys(updates).length > 0,
      'At least one supplier field must be provided',
    ),
) {}
