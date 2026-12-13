import type { Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { startServer } from '../../../src/server.js';
import { TEST_DATABASE_URL, useTestDatabase } from '../../support/test-database.js';

/**
 * Tests use cheap argon2 settings for speed. This drives the real production startup
 * (startServer, as main.ts calls it) and checks the stored hash, so if production ever
 * stops using the strong settings this test fails rather than hashing silently getting weak.
 */
describe('production password hashing', () => {
  const t = useTestDatabase();

  it('stores passwords with the strong production cost when the app starts normally', async () => {
    let app: Express | undefined;
    startServer(
      { JWT_SECRET: 'p'.repeat(32), DATABASE_URL: TEST_DATABASE_URL },
      {
        listen: (started) => {
          app = started;
        },
      },
    );
    if (!app) throw new Error('startServer did not start the app');

    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Asha', email: 'asha@example.com', password: 'correct horse' });

    expect(res.status).toBe(201);
    const { passwordHash } = await t.db.selectFrom('users').select('passwordHash').executeTakeFirstOrThrow();
    expect(passwordHash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
  });
});
