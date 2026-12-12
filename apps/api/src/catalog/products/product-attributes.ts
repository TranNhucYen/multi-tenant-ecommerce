import type { Prisma } from '../../generated/prisma/client';
import type { ProductVariantAttribute } from '../types/catalog-response.type';

export const attributeLinkSelect = {
  attributeValues: {
    select: {
      id: true,
      value: true,
      attributes: { select: { id: true, name: true } },
    },
  },
} satisfies Prisma.VariantAttributeValueSelect;

type AttributeLink = Prisma.VariantAttributeValueGetPayload<{
  select: typeof attributeLinkSelect;
}>;

export function toProductAttributes(
  links: AttributeLink[],
): ProductVariantAttribute[] {
  return links.map(({ attributeValues }) => ({
    attributeId: attributeValues.attributes.id.toString(),
    valueId: attributeValues.id.toString(),
    name: attributeValues.attributes.name,
    value: attributeValues.value,
  }));
}
