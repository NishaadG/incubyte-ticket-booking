import { sql, type Kysely } from 'kysely';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { createDatabase } from '../../src/db/database.js';
import { runMigrations } from '../../src/db/migrate.js';
import type { Database } from '../../src/db/schema.js';
import { assertIsTestDatabase } from './test-database-guard.js';

/**
 * The local Docker Compose test database unless CI points elsewhere. LOCAL ONLY: its password
 * is LOCAL_DB_PASSWORD, defaulting to the throwaway container's default.
 */
const localDbPassword = process.env.LOCAL_DB_PASSWORD ?? 'postgres';
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? `postgres://postgres:${localDbPassword}@localhost:55432/ticket_booking_test`;

/**
 * Runs once before the API suite: wipes the test database and applies the real
 * migrations, so the schema is built exactly as in production (ASSUMPTIONS #22).
 */
export async function resetAndMigrateTestDatabase(): Promise<void> {
  assertIsTestDatabase(TEST_DATABASE_URL);
  const db = createDatabase(TEST_DATABASE_URL, { maxConnections: 1 });
  try {
    await sql`drop schema public cascade`.execute(db);
    await sql`create schema public`.execute(db);
  } finally {
    await db.destroy();
  }
  await runMigrations(TEST_DATABASE_URL);
}

/**
 * For API test files that use the database: opens a pool (larger than 1, so simultaneous
 * requests really overlap) and empties every table before each test, except the
 * migration bookkeeping tables.
 */
export function useTestDatabase(): { readonly db: Kysely<Database> } {
  let db: Kysely<Database> | undefined;

  beforeAll(() => {
    assertIsTestDatabase(TEST_DATABASE_URL);
    db = createDatabase(TEST_DATABASE_URL, { maxConnections: 20 });
  });

  beforeEach(async () => {
    await truncateAllTables(handle.db);
  });

  afterAll(async () => {
    await db?.destroy();
  });

  const handle = {
    get db(): Kysely<Database> {
      if (!db) throw new Error('useTestDatabase(): the database is only available inside tests.');
      return db;
    },
  };
  return handle;
}

async function truncateAllTables(db: Kysely<Database>): Promise<void> {
  const { rows } = await sql<{ tableName: string }>`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE' and table_name not like 'kysely_%'
  `.execute(db);
  if (rows.length === 0) return;
  const tables = sql.join(rows.map((r) => sql.table(r.tableName)));
  await sql`truncate ${tables} restart identity cascade`.execute(db);
}
