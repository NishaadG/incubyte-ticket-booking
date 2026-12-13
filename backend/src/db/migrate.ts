import { Kysely, PostgresDialect } from 'kysely';
import { Migrator, type MigrationResultSet } from 'kysely/migration';
import pg from 'pg';
import { migrations } from './migrations/index.js';

/**
 * Runs the hand-written migrations (ASSUMPTIONS #25). The same function migrates
 * development, production and the test database, so tests check the schema production gets.
 *
 * Migrations use a plain connection without the camelCase plugin, so they spell out the
 * real snake_case column names.
 */
export async function runMigrations(databaseUrl: string, direction: 'latest' | 'down' = 'latest'): Promise<void> {
  const db = new Kysely<unknown>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: databaseUrl, max: 1 }) }),
  });
  try {
    const migrator = new Migrator({ db, provider: { getMigrations: () => Promise.resolve(migrations) } });
    const result = direction === 'latest' ? await migrator.migrateToLatest() : await migrator.migrateDown();
    throwIfFailed(result);
  } finally {
    await db.destroy();
  }
}

function throwIfFailed({ error, results = [] }: MigrationResultSet): void {
  const failed = results.find((r) => r.status === 'Error');
  if (error !== undefined || failed) {
    const cause = error instanceof Error ? error : new Error(String(error));
    throw new Error(`Migration ${failed?.migrationName ?? ''} failed: ${cause.message}`, { cause });
  }
}
