# Multi-tenant Ecommerce

A multi-tenant store-management platform for independent businesses. Each business operates its own storefront and manages its own catalog, inventory, customers, orders, payments, shipping, purchasing, cashbook, and promotions. It is not a marketplace that connects multiple sellers to shared customers, like Shopee.


## Monorepo

This repository uses pnpm workspaces and Turborepo.

~~~text
.
├── apps/
│   ├── api/                  # NestJS API and Prisma database schema
│   └── web/                  # Next.js web application
├── packages/
│   ├── api/                  # Shared API types and resources
│   ├── ui/                   # Shared UI components
│   ├── eslint-config/        # Shared ESLint configuration
│   ├── jest-config/          # Shared Jest configuration
│   └── typescript-config/    # Shared TypeScript configuration
└── .agents/architecture/     # Database and business design documents
~~~

Run workspace commands from the repository root.

## Prerequisites

- Node.js 26.12 or newer
- pnpm 12.14
- PostgreSQL database

Install workspace dependencies:

~~~bash
pnpm install
~~~

## PostgreSQL and Prisma

### 1. Configure the connection URL

Create or update `apps/api/.env`:

~~~env
DATABASE_URL="postgresql://<user>:<password>@localhost:<port>/multi_tenant_ecommerce?schema=public"
~~~

Do not commit `.env` files.

### 2. Prisma packages

The API uses Prisma ORM 7:

~~~powershell
pnpm --filter api add @prisma/client@7
pnpm --filter api add -D prisma@7 dotenv
~~~

- `@prisma/client` is used by NestJS to query PostgreSQL.
- `prisma` provides schema, migration, validation, and generation commands.
- `dotenv` loads `DATABASE_URL` for Prisma CLI configuration.

### 3. Prisma files

The current Prisma setup lives in `apps/api`:

- `prisma/schema.prisma`: the Prisma data model.
- `prisma7.config.ts`: Prisma CLI configuration.
- `prisma/migrations/`: versioned database migrations.
- `src/generated/prisma/`: generated Prisma Client. Do not edit or commit this directory.

Validate the schema without changing the database:

~~~powershell
pnpm --filter api prisma validate --config prisma7.config.ts
~~~

### 4. Create and apply migrations

Create a migration file without applying it:

~~~powershell
pnpm --filter api prisma migrate dev --name <migration_name> --create-only --config prisma7.config.ts
~~~

Review the generated SQL. Add PostgreSQL-only features, such as `CHECK` constraints, partial indexes, or functional indexes, to that migration when needed.

Apply pending migrations to the local development database:

~~~powershell
pnpm --filter api prisma migrate dev --config prisma7.config.ts
~~~

Generate Prisma Client after changing `schema.prisma`:

~~~powershell
pnpm --filter api prisma generate --config prisma7.config.ts
~~~

Run the database seed:

~~~powershell
pnpm --filter api prisma db seed
~~~

## Common Commands

~~~bash
pnpm dev          # Start all development tasks
pnpm dev:api      # Start the NestJS API
pnpm dev:web      # Start the Next.js app
pnpm lint         # Run linting
pnpm check-types  # Run TypeScript checks
pnpm test         # Run unit tests
~~~
