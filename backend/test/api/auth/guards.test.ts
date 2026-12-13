import { SignJWT } from 'jose';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, TEST_JWT_SECRET } from '../../support/test-app.js';
import { useTestDatabase } from '../../support/test-database.js';

/**
 * No real protected or admin endpoint exists until Slice 3, so these use test-only routes
 * mounted through buildApp's additionalRoutes hook (spec S2-16).
 */
describe('login and admin guards', () => {
  const t = useTestDatabase();
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    app = createTestApp(t.db, (router, { requireLogin, requireAdmin }) => {
      router.get('/test/me', requireLogin, (_req, res) => {
        res.json(res.locals.currentUser);
      });
      router.get('/test/admin-only', requireLogin, requireAdmin, (_req, res) => {
        res.json({ ok: true });
      });
    });
  });

  async function registeredUser() {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Asha', email: 'asha@example.com', password: 'correct horse' });
    return res.body as { token: string; user: { id: string } };
  }

  const withToken = (path: string, token: string) => request(app).get(path).set('Authorization', `Bearer ${token}`);

  const sign = (claims: { sub?: string; exp?: number }, secret = TEST_JWT_SECRET, alg = 'HS256') => {
    const jwt = new SignJWT({}).setProtectedHeader({ alg }).setIssuedAt();
    if (claims.sub) jwt.setSubject(claims.sub);
    jwt.setExpirationTime(claims.exp ?? '1h');
    return jwt.sign(new TextEncoder().encode(secret));
  };

  it('lets a valid token through and identifies the user (role from the database)', async () => {
    const { token, user } = await registeredUser();

    const res = await withToken('/api/test/me', token);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id: user.id, role: 'user' });
  });

  it('returns 401 UNAUTHENTICATED without a token (S2-12)', async () => {
    const res = await request(app).get('/api/test/me');

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ code: 'UNAUTHENTICATED' });
  });

  it.each(['Basic abc123', 'Bearer', 'Bearer ', 'token-without-scheme'])(
    'returns 401 for a malformed Authorization header %j',
    async (header) => {
      const res = await request(app).get('/api/test/me').set('Authorization', header);

      expect(res.status).toBe(401);
      expect(res.body).toMatchObject({ code: 'UNAUTHENTICATED' });
    },
  );

  it('returns 401 for expired, wrong-secret, other-algorithm and tampered tokens (S2-13)', async () => {
    const { token, user } = await registeredUser();
    const [header, payload] = token.split('.');
    const badTokens = [
      await sign({ sub: user.id, exp: Math.floor(Date.now() / 1000) - 10 }),
      await sign({ sub: user.id }, 'another-secret-of-32-characters!'),
      await sign({ sub: user.id }, TEST_JWT_SECRET, 'HS512'),
      `${header}.${payload}.forged-signature`,
    ];

    for (const bad of badTokens) {
      const res = await withToken('/api/test/me', bad);
      expect(res.status).toBe(401);
    }
  });

  it('returns 401 for a valid token whose user no longer exists (S2-14)', async () => {
    const { token } = await registeredUser();
    await t.db.deleteFrom('users').execute();

    const res = await withToken('/api/test/me', token);

    expect(res.status).toBe(401);
  });

  it('returns 403 FORBIDDEN to a non-admin on an admin route (S2-16)', async () => {
    const { token } = await registeredUser();

    const res = await withToken('/api/test/admin-only', token);

    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
  });

  it('checks login before role: no token on an admin route is 401, not 403 (A#28)', async () => {
    const res = await request(app).get('/api/test/admin-only');

    expect(res.status).toBe(401);
  });

  it('reads the role from the database on every request: promotion and demotion apply to an existing token (S2-15)', async () => {
    const { token, user } = await registeredUser();

    await t.db.updateTable('users').set({ role: 'admin' }).where('id', '=', user.id).execute();
    expect((await withToken('/api/test/admin-only', token)).status).toBe(200);

    await t.db.updateTable('users').set({ role: 'user' }).where('id', '=', user.id).execute();
    expect((await withToken('/api/test/admin-only', token)).status).toBe(403);
  });
});
