import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // main.ts is a one-line entry point that only calls startServer(process.env);
      // startServer itself is covered.
      exclude: ['src/main.ts'],
      reporter: ['text', 'html', 'json-summary'],
    },
    projects: [
      {
        test: {
          name: 'unit',
          include: ['test/unit/**/*.test.ts'],
        },
      },
      {
        test: {
          name: 'api',
          include: ['test/api/**/*.test.ts'],
          // API test files share one test database and empty its tables before each
          // test, so files must not run in parallel (ASSUMPTIONS #22).
          fileParallelism: false,
        },
      },
    ],
  },
});
