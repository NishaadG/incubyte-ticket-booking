import { CamelCasePlugin, Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Database } from './schema.js';

export interface DatabaseOptions {
  /** Most connections the pool may open. Tests for simultaneous requests need more than 1 (ASSUMPTIONS #18). */
  maxConnections?: number;
}

/**
 * The app's database handle. Columns are snake_case in PostgreSQL and camelCase in code
 * (ASSUMPTIONS #33); CamelCasePlugin converts between them.
 */
export function createDatabase(databaseUrl: string, { maxConnections = 10 }: DatabaseOptions = {}): Kysely<Database> {
  return new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new pg.Pool({ connectionString: databaseUrl, max: maxConnections }) }),
    plugins: [new CamelCasePlugin()],
  });
}
