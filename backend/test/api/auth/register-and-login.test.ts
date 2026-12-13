import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createTestApp } from '../../support/test-app.js';
import { useTestDatabase } from '../../support/test-database.js';

describe('register and login', () => {
  const t = useTestDatabase();
  let app: ReturnType<typeof createTestApp>;

  beforeEach(() => {
    app = createTestApp(t.db);
  });

  const valid = { name: 'Asha Rao', email: 'asha@example.com', password: 'correct horse' };
  const register = (body: unknown) =>
    request(app)
      .post('/api/auth/register')
      .send(body as object);
  const login = (body: unknown) =>
    request(app)
      .post('/api/auth/login')
      .send(body as object);

  const fieldsWithErrors = (body: { errors?: { field: string }[] }) => (body.errors ?? []).map((e) => e.field);

  describe('POST /api/auth/register', () => {
    it('creates a normal user and logs them in: 201 with a token and the user (S2-01, A#26)', async () => {
      const res = await register(valid);

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        token: expect.any(String),
        user: { id: expect.any(String), name: 'Asha Rao', email: 'asha@example.com', role: 'user' },
      });
    });

    it('never returns or stores the plain password (S2-07)', async () => {
      const res = await register(valid);

      expect(res.text).not.toContain('correct horse');
      expect(res.text).not.toContain('passwordHash');
      const row = await t.db.selectFrom('users').selectAll().executeTakeFirstOrThrow();
      expect(row.passwordHash).not.toContain('correct horse');
    });

    it('stores two users with the same password under different hashes (S2-07)', async () => {
      await register(valid);
      await register({ ...valid, email: 'ravi@example.com' });

      const rows = await t.db.selectFrom('users').select('passwordHash').execute();
      expect(rows[0]?.passwordHash).not.toBe(rows[1]?.passwordHash);
    });

    it('rejects a role in the body with 400 and creates nobody (S2-02, A#27)', async () => {
      const res = await register({ ...valid, role: 'admin' });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(fieldsWithErrors(res.body)).toContain('role');
      expect(await t.db.selectFrom('users').selectAll().execute()).toHaveLength(0);
    });

    it('trims the name, and rejects an empty or over-100-character name (S2-03)', async () => {
      expect((await register({ ...valid, name: '  Asha  ' })).body.user.name).toBe('Asha');

      for (const name of ['   ', 'a'.repeat(101)]) {
        const res = await register({ ...valid, email: `${name.length}@example.com`, name });
        expect(res.status).toBe(400);
        expect(fieldsWithErrors(res.body)).toEqual(['name']);
      }
      expect((await register({ ...valid, email: 'long@example.com', name: 'a'.repeat(100) })).status).toBe(201);
    });

    it('rejects an invalid email (S2-04)', async () => {
      const res = await register({ ...valid, email: 'not-an-email' });

      expect(res.status).toBe(400);
      expect(fieldsWithErrors(res.body)).toEqual(['email']);
    });

    it('accepts passwords of 8 and 128 characters, and rejects 7 and 129 (S2-05)', async () => {
      expect((await register({ ...valid, email: 'a@example.com', password: 'p'.repeat(8) })).status).toBe(201);
      expect((await register({ ...valid, email: 'b@example.com', password: 'p'.repeat(128) })).status).toBe(201);

      for (const password of ['p'.repeat(7), 'p'.repeat(129)]) {
        const res = await register({ ...valid, email: 'c@example.com', password });
        expect(res.status).toBe(400);
        expect(fieldsWithErrors(res.body)).toEqual(['password']);
      }
    });

    it('stores the email trimmed and in lowercase, and refuses it again in any letter case (S2-06)', async () => {
      const first = await register({ ...valid, email: '  Asha@Example.COM ' });
      expect(first.body.user.email).toBe('asha@example.com');

      const again = await register({ ...valid, email: 'ASHA@example.com' });
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'EMAIL_TAKEN' });
    });

    it('lists every missing field at once', async () => {
      const res = await register({});

      expect(res.status).toBe(400);
      expect(fieldsWithErrors(res.body).sort()).toEqual(['email', 'name', 'password']);
    });

    it('rejects a body that is not a JSON object', async () => {
      expect((await register([valid])).status).toBe(400);
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await register(valid);
    });

    it('returns 200 with a token and the user, ignoring email letter case (S2-08, A#26)', async () => {
      const res = await login({ email: 'ASHA@example.com', password: 'correct horse' });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        token: expect.any(String),
        user: { id: expect.any(String), name: 'Asha Rao', email: 'asha@example.com', role: 'user' },
      });
    });

    it('answers a wrong password and an unknown email with identical 401 bodies (S2-09)', async () => {
      const wrongPassword = await login({ email: valid.email, password: 'wrong password' });
      const unknownEmail = await login({ email: 'nobody@example.com', password: 'correct horse' });

      expect(wrongPassword.status).toBe(401);
      expect(wrongPassword.body).toMatchObject({ code: 'INVALID_CREDENTIALS' });
      expect(unknownEmail.status).toBe(401);
      expect(unknownEmail.body).toEqual(wrongPassword.body);
    });

    it('returns 400 when the email or password is missing (S2-10)', async () => {
      const res = await login({});

      expect(res.status).toBe(400);
      expect(fieldsWithErrors(res.body).sort()).toEqual(['email', 'password']);
    });

    it('rejects unknown fields (A#27)', async () => {
      const res = await login({ ...valid, rememberMe: true });

      expect(res.status).toBe(400);
      expect(fieldsWithErrors(res.body)).toContain('rememberMe');
    });
  });
});
