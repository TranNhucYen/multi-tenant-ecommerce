import type { Prisma } from '../../generated/prisma/client';

const unitSelect = { id: true, name: true } as const;
const valueSelect = { id: true, attributeId: true, value: true } as const;

export async function findOrCreateUnits(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  names: string[],
) {
  const wanted = distinctNames(names);
  const existing = await tx.unit.findMany({
    where: { storeId, name: { in: wanted, mode: 'insensitive' } },
    select: unitSelect,
  });
  const units = new Map(
    existing.map(({ id, name }) => [name.toLowerCase(), id]),
  );
  const missing = wanted.filter((name) => !units.has(name.toLowerCase()));
  if (missing.length) {
    const created = await tx.unit.createManyAndReturn({
      data: missing.map((name) => ({ storeId, name })),
      select: unitSelect,
    });
    for (const { id, name } of created) units.set(name.toLowerCase(), id);
  }
  return units;
}

export async function findOrCreateAttributeValues(
  tx: Prisma.TransactionClient,
  storeId: bigint,
  input: { name: string; value: string }[],
) {
  const result = new Map<string, { id: bigint; attributeId: bigint }>();
  if (!input.length) return result;

  const names = distinctNames(input.map(({ name }) => name));
  const existing = await tx.attribute.findMany({
    where: { storeId, name: { in: names, mode: 'insensitive' } },
    select: unitSelect,
  });
  const attributes = new Map(
    existing.map(({ id, name }) => [name.toLowerCase(), id]),
  );
  const missing = names.filter((name) => !attributes.has(name.toLowerCase()));
  if (missing.length) {
    const created = await tx.attribute.createManyAndReturn({
      data: missing.map((name) => ({ storeId, name })),
      select: unitSelect,
    });
    for (const { id, name } of created) attributes.set(name.toLowerCase(), id);
  }

  const valuesByAttribute = new Map<bigint, Map<string, string>>();
  for (const { name, value } of input) {
    const id = attributes.get(name.toLowerCase())!;
    const values = valuesByAttribute.get(id) ?? new Map<string, string>();
    if (!values.has(value.toLowerCase()))
      values.set(value.toLowerCase(), value);
    valuesByAttribute.set(id, values);
  }

  const existingValues = await tx.attributeValue.findMany({
    where: {
      storeId,
      OR: [...valuesByAttribute].map(([attributeId, values]) => ({
        attributeId,
        value: { in: [...values.values()], mode: 'insensitive' },
      })),
    },
    select: valueSelect,
  });
  const values = new Map(
    existingValues.map((row) => [valueKey(row.attributeId, row.value), row]),
  );
  const missingValues = [...valuesByAttribute].flatMap(
    ([attributeId, desired]) =>
      [...desired.values()]
        .filter((value) => !values.has(valueKey(attributeId, value)))
        .map((value) => ({ storeId, attributeId, value })),
  );
  if (missingValues.length) {
    const created = await tx.attributeValue.createManyAndReturn({
      data: missingValues,
      select: valueSelect,
    });
    for (const row of created)
      values.set(valueKey(row.attributeId, row.value), row);
  }

  for (const { name, value } of input) {
    const row = values.get(
      valueKey(attributes.get(name.toLowerCase())!, value),
    )!;
    result.set(attributeOptionKey(name, value), row);
  }
  return result;
}

export function attributeOptionKey(name: string, value: string) {
  return JSON.stringify([name.toLowerCase(), value.toLowerCase()]);
}

function valueKey(attributeId: bigint, value: string) {
  return `${attributeId}:${value.toLowerCase()}`;
}

function distinctNames(names: string[]) {
  const namesByCase = new Map<string, string>();
  for (const name of names) {
    const key = name.toLowerCase();
    if (!namesByCase.has(key)) namesByCase.set(key, name);
  }
  return [...namesByCase.values()];
}
