import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // Thin command-line entry points that only pass process.env to tested functions.
      exclude: ['src/main.ts', 'src/db/migrate-cli.ts', 'src/seed/seed-cli.ts'],
      reporter: ['text', 'html', 'json-summary'],
    },
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/unit/**/*.test.ts'],
          sequence: { groupOrder: 0 },
        },
      },
      {
        test: {
          name: 'api',
          include: ['test/api/**/*.test.ts'],
          // Wipes the test database and applies the real migrations once, before any API test file.
          globalSetup: ['test/support/api-global-setup.ts'],
          // API test files share one test database and empty its tables before each
          // test, so files must not run in parallel (ASSUMPTIONS #22).
          fileParallelism: false,
          // Files already run one after another, so they can share loaded modules instead of
          // each re-importing Express, Kysely, pg, argon2 and zod (~5 s per file). No API
          // test mocks modules, and each file opens and closes its own database pool.
          isolate: false,
          // Needed once this project runs in a single shared worker: unit tests run first, then these.
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
