import { CamelCasePlugin, Kysely, PostgresDialect } from 'kysely';
import pg from 'pg';
import type { Database } from './schema.js';

// pg returns bigint (int8) columns as strings by default, to be safe beyond 2^53. Our only
// bigint is a booking total, at most 1.5 × 10^13 paise, well within exact JavaScript numbers.
pg.types.setTypeParser(pg.types.builtins.INT8, (value) => Number(value));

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
