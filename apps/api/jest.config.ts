import { nestConfig } from '@repo/jest-config';

export default {
  ...nestConfig,
  // Prisma's generated TypeScript imports use the compiled .js extension.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
};
