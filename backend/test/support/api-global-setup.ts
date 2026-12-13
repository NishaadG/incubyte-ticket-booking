import { resetAndMigrateTestDatabase } from './test-database.js';

/** Vitest global setup for the `api` project: runs once before any API test file. */
export default async function setup(): Promise<void> {
  await resetAndMigrateTestDatabase();
}
