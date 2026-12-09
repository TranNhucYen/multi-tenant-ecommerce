import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { positiveBigIntIdSchema } from '../../authorization/pipes/positive-bigint-id.pipe';
import { moneySchema } from '../../common/money.validation';
import { RETURN_INSPECTION_PREFIX } from '../shipping.constants';

const shipmentNote = z.string().trim().min(1).max(2_000);
const baseQuantity = z.number().int().min(0).max(2_147_483_647);

export const returnInspectionSchema = z.strictObject({
  note: shipmentNote,
  items: z
    .array(
      z
        .strictObject({
          variantId: positiveBigIntIdSchema,
          receivedBaseQuantity: baseQuantity,
          sellableBaseQuantity: baseQuantity,
        })
        .refine(
          (item) => item.sellableBaseQuantity <= item.receivedBaseQuantity,
          {
            message: 'Sellable quantity cannot exceed received quantity',
            path: ['sellableBaseQuantity'],
          },
        ),
    )
    .max(100)
    .refine(
      (items) =>
        new Set(items.map(({ variantId }) => variantId)).size === items.length,
      'Each variant can appear only once',
    ),
});

const carrierFields = z.strictObject({
  name: z.string().trim().min(1).max(150),
  phone: z.string().trim().min(1).max(32).nullable().optional(),
  trackingUrlTemplate: z
    .string()
    .trim()
    .min(1)
    .max(2_000)
    .refine((value) => {
      const url = URL.parse(
        value.replaceAll('{trackingCode}', 'tracking-code'),
      );
      return (
        url !== null &&
        ['https:', 'http:'].includes(url.protocol) &&
        !url.username &&
        !url.password
      );
    }, 'Tracking URL must be an HTTP or HTTPS URL without credentials')
    .nullable()
    .optional(),
});

export class CreateShippingCarrierDto extends createZodDto(carrierFields) {}

export class UpdateShippingCarrierDto extends createZodDto(
  carrierFields
    .partial()
    .extend({ isActive: z.boolean().optional() })
    .refine(
      (data) => Object.keys(data).length > 0,
      'Provide at least one carrier field to update',
    ),
) {}

export class CreateShipmentDto extends createZodDto(
  z.strictObject({
    carrierId: positiveBigIntIdSchema,
    trackingCode: z.string().trim().min(1).max(150).optional(),
    shippingCost: moneySchema.default('0'),
    collectOnDelivery: z.boolean(),
    note: z.string().trim().min(1).max(2_000).optional(),
  }),
) {}

export class UpdateShipmentStatusDto extends createZodDto(
  z.strictObject({
    status: z.enum([
      'picked_up',
      'in_transit',
      'delivered',
      'failed',
      'returned',
    ]),
    note: shipmentNote
      .refine(
        (value) => !value.startsWith(RETURN_INSPECTION_PREFIX.trimEnd()),
        'Status notes cannot use the return inspection format',
      )
      .optional(),
  }),
) {}

export class RecordShipmentReturnInspectionDto extends createZodDto(
  returnInspectionSchema,
) {}
