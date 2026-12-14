import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

const prefixes = {
  stock_checks: 'KK',
  purchase_orders: 'PN',
  purchase_invoices: 'HDM',
  sales_returns: 'THB',
  purchase_returns: 'THN',
} as const;

const maxCodeAttempts = 10;
export type DocumentTable = keyof typeof prefixes;
export type DocumentNumbering = { id: bigint; code: string };

export function documentNumbering(
  table: DocumentTable,
  id: bigint,
): DocumentNumbering {
  return { id, code: `${prefixes[table]}-${id.toString().padStart(6, '0')}` };
}

export async function nextDocumentNumber(
  tx: Prisma.TransactionClient,
  table: DocumentTable,
) {
  const [{ id }] = await tx.$queryRaw<[{ id: bigint }]>`
    SELECT nextval(pg_get_serial_sequence(${table}, 'id')) AS id
  `;
  return documentNumbering(table, id);
}

export async function allocateDocumentNumber<Document>(
  tx: Prisma.TransactionClient,
  table: DocumentTable,
  tryUse: (numbering: DocumentNumbering) => Promise<Document | undefined>,
) {
  for (let attempt = 0; attempt < maxCodeAttempts; attempt++) {
    const document = await tryUse(await nextDocumentNumber(tx, table));
    if (document) return document;
  }
  throw new ConflictException('Could not assign a document code. Try again');
}

export async function createWithGeneratedCode<Document>(
  tx: Prisma.TransactionClient,
  table: DocumentTable,
  insert: (numbering: DocumentNumbering) => Promise<Document[]>,
  reserved?: DocumentNumbering,
) {
  if (reserved) {
    const [document] = await insert(reserved);
    if (!document) {
      throw new ConflictException(
        'The reserved document code is already in use',
      );
    }
    return document;
  }
  return allocateDocumentNumber(tx, table, async (numbering) => {
    const [document] = await insert(numbering);
    return document;
  });
}
