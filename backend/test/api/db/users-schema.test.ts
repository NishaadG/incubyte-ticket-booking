import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../support/test-database.js';

// These write straight to the database, bypassing the service, to prove the database
// itself enforces the rules (spec S2-21).
describe('users table', () => {
  const t = useTestDatabase();

  const user = (email: string) => ({ name: 'Asha', email, passwordHash: 'hash' });

  it('gives a new user a UUID id, the user role and a creation time by default', async () => {
    const row = await t.db
      .insertInto('users')
      .values(user('asha@example.com'))
      .returningAll()
      .executeTakeFirstOrThrow();

    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.role).toBe('user');
    expect(row.createdAt).toBeInstanceOf(Date);
  });

  it('rejects a second user whose email differs only in letter case', async () => {
    await t.db.insertInto('users').values(user('asha@example.com')).execute();

    await expect(t.db.insertInto('users').values(user('ASHA@example.com')).execute()).rejects.toMatchObject({
      code: '23505', // unique_violation
    });
  });

  it('rejects a role other than user or admin', async () => {
    await expect(
      t.db
        .insertInto('users')
        .values({ ...user('asha@example.com'), role: 'superuser' as 'admin' })
        .execute(),
    ).rejects.toMatchObject({ code: '23514' }); // check_violation
  });
});
