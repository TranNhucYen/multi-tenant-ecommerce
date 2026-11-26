import 'dotenv/config';

import * as argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../../src/generated/prisma/client';
import { PERMISSIONS } from '../../src/authorization/permission-catalog';

function requiredEnvironmentValue(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} must be set before running the database seed.`);
  }

  return value;
}

async function main() {
  const databaseUrl = requiredEnvironmentValue('DATABASE_URL');
  const superAdminEmail = requiredEnvironmentValue('SUPERADMIN_EMAIL');
  const superAdminPassword = requiredEnvironmentValue('SUPERADMIN_PASSWORD');
  const adapter = new PrismaPg({ connectionString: databaseUrl });
  const prisma = new PrismaClient({ adapter });
  const passwordHash = await argon2.hash(superAdminPassword);

  try {
    await prisma.$transaction(async (transaction) => {
      for (const [code, description] of Object.entries(PERMISSIONS)) {
        await transaction.permission.upsert({
          where: { code },
          create: { code, description },
          update: { description },
        });
      }

      await transaction.user.upsert({
        where: { email: superAdminEmail },
        create: {
          email: superAdminEmail,
          password: passwordHash,
          fullName: 'Super Administrator',
          type: 'admin',
          adminRole: 'super_admin',
          status: 'active',
        },
        update: {
          fullName: 'Super Administrator',
          type: 'admin',
          adminRole: 'super_admin',
          status: 'active',
        },
      });
    });

    console.log(
      `Seeded ${Object.keys(PERMISSIONS).length} permissions and ${superAdminEmail}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('Database seed failed:', error);
  process.exitCode = 1;
});
