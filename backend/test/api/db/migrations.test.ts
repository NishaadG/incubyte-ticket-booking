import { sql } from 'kysely';
import { describe, expect, it } from 'vitest';
import { runMigrations } from '../../../src/db/migrate.js';
import { migrations } from '../../../src/db/migrations/index.js';
import { TEST_DATABASE_URL, useTestDatabase } from '../../support/test-database.js';

describe('migrations', () => {
  const t = useTestDatabase();

  const tableExists = async (name: string) => {
    const { rows } = await sql<{ exists: boolean }>`select to_regclass(${name}) is not null as exists`.execute(t.db);
    return rows[0]?.exists ?? false;
  };

  it('can undo every migration and apply them all again, leaving the schema as before', async () => {
    for (let i = 0; i < Object.keys(migrations).length; i++) {
      await runMigrations(TEST_DATABASE_URL, 'down');
    }
    expect(await tableExists('users')).toBe(false);

    await runMigrations(TEST_DATABASE_URL, 'latest');
    expect(await tableExists('users')).toBe(true);
  });

  it('is a no-op when already up to date', async () => {
    await expect(runMigrations(TEST_DATABASE_URL, 'latest')).resolves.toBeUndefined();
  });

  it('reports a failed migration with its cause', async () => {
    await sql`drop table users`.execute(t.db);

    await expect(runMigrations(TEST_DATABASE_URL, 'down')).rejects.toThrow(/create-users.*users/);

    await sql`delete from kysely_migration`.execute(t.db);
    await runMigrations(TEST_DATABASE_URL, 'latest');
    expect(await tableExists('users')).toBe(true);
  });
});
