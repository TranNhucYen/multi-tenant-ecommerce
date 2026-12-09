import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe } from '@jest/globals';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client';

const databaseUrl = process.env.TEST_DATABASE_URL;
export const describeWithDatabase: typeof describe.skip = databaseUrl
  ? describe
  : describe.skip;

export async function openTestDatabase() {
  const schema = `api_e2e_${randomUUID().replaceAll('-', '')}`;
  const migration = await readFile(
    join(__dirname, '../prisma/migrations/20261120101016_init/migration.sql'),
    'utf8',
  );
  const admin = new Client({ connectionString: databaseUrl });
  let schemaCreated = false;
  try {
    await admin.connect();
    await admin.query(`CREATE SCHEMA "${schema}"`);
    schemaCreated = true;
    await admin.query(`SET search_path TO "${schema}"`);
    await admin.query(migration);
  } catch (error) {
    try {
      if (schemaCreated) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await admin.end();
    }
    throw error;
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg(
      { connectionString: databaseUrl, options: `-c search_path=${schema}` },
      { schema },
    ),
  });
  return {
    prisma,
    async close() {
      try {
        await prisma.$disconnect();
      } finally {
        try {
          await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
        } finally {
          await admin.end();
        }
      }
    },
  };
}
