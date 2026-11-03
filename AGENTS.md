# Repository Guidelines

## Project Structure & Module Organization

This pnpm/Turborepo monorepo keeps runnable applications in `apps/` and shared code and tooling in `packages/`. `apps/api` is the NestJS backend; its source and unit tests live in `src/`, with end-to-end tests in `test/`. `apps/web` is the Next.js frontend, with routes and layouts in `app/`, static assets in `public/`, and shared UI components in `packages/ui/src/`. `packages/api` contains API types and resources shared with the frontend. ESLint, Jest, and TypeScript presets are maintained in their respective `packages/*-config` packages.

## Build, Test, and Development Commands

Run commands from the repository root after `pnpm install` (Node.js 26.12+ and pnpm 12.14.0 are specified).

- `pnpm dev` starts available app development servers; use `pnpm dev:web` or `pnpm dev:api` to select one.
- `pnpm build` builds workspace packages and apps through Turborepo.
- `pnpm test` runs configured unit tests; `pnpm test:e2e` runs API end-to-end tests.
- `pnpm lint` runs ESLint, and `pnpm check-types` runs workspace TypeScript checks.
- `pnpm format` applies Prettier to TypeScript, TSX, and Markdown files.

## Coding Style & Naming Conventions

Use TypeScript for application and package code. Follow the repository Prettier and ESLint configurations rather than introducing local style rules. Use PascalCase for React components and classes, camelCase for functions, variables, and service methods, and kebab-case for feature directories (for example, `apps/api/src/links/`). Keep NestJS controllers, services, modules, DTOs, and entities grouped by feature.

## Testing Guidelines

API unit tests use Jest and live next to source files with the `.spec.ts` suffix (for example, `links.service.spec.ts`). API end-to-end tests live under `apps/api/test/` and use the `*.e2e-spec.ts` suffix. Run `pnpm test` and `pnpm test:e2e` from the root; use `pnpm turbo run test --filter=api` to target the API. Add or update tests when changing behavior.

## Commit & Pull Request Guidelines

The available Git history contains `chore: init project`, consistent with a `type: summary` commit subject. Keep subjects short and action-oriented, using types such as `feat`, `fix`, or `chore`. Pull requests should explain the change and its rationale, link related issues when applicable, and include screenshots for visible frontend changes. Note relevant test, lint, and type-check results.

## Security & Configuration

Keep credentials and machine-specific settings out of source control. Use local environment files for secrets and never commit real tokens or passwords; Turborepo treats `.env.*local` files as task dependencies.
