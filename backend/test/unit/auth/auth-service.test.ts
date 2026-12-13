import { beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../../../src/auth/auth-service.js';
import { ConflictError, UnauthenticatedError } from '../../../src/domain/errors.js';
import { FakePasswordHasher, FakeTokenService, InMemoryUserRepository } from './fakes.js';

describe('AuthService', () => {
  let users: InMemoryUserRepository;
  let hasher: FakePasswordHasher;
  let auth: AuthService;

  beforeEach(() => {
    users = new InMemoryUserRepository();
    hasher = new FakePasswordHasher();
    auth = new AuthService(users, hasher, new FakeTokenService());
  });

  const asha = { name: 'Asha Rao', email: 'asha@example.com', password: 'correct horse' };

  describe('register', () => {
    it('creates a normal user, never an admin (A#13)', async () => {
      const { user } = await auth.register(asha);

      expect(user).toEqual({ id: expect.any(String), name: 'Asha Rao', email: 'asha@example.com', role: 'user' });
      expect(users.users[0]?.role).toBe('user');
    });

    it('stores only the hashed password, and never returns it', async () => {
      const result = await auth.register(asha);

      expect(users.users[0]?.passwordHash).toBe('hashed:correct horse');
      expect(JSON.stringify(result)).not.toContain('correct horse');
      expect(JSON.stringify(result)).not.toContain('hashed:');
    });

    it('logs the new user in straight away with a token (A#26)', async () => {
      const { token, user } = await auth.register(asha);

      expect(token).toBe(`token-for:${user.id}`);
    });

    it('stores the email trimmed and in lowercase (A#1)', async () => {
      await auth.register({ ...asha, email: '  Asha@Example.COM ' });

      expect(users.users[0]?.email).toBe('asha@example.com');
    });

    it('rejects an email already registered in any letter case with EMAIL_TAKEN', async () => {
      await auth.register(asha);

      const attempt = auth.register({ ...asha, email: 'ASHA@example.com' });

      await expect(attempt).rejects.toBeInstanceOf(ConflictError);
      await expect(attempt).rejects.toMatchObject({ code: 'EMAIL_TAKEN', errors: [{ field: 'email' }] });
      expect(users.users).toHaveLength(1);
    });
  });

  describe('login', () => {
    beforeEach(async () => {
      await auth.register(asha);
    });

    it('returns a token and the user for the right email and password', async () => {
      const { token, user } = await auth.login({ email: asha.email, password: asha.password });

      expect(user).toMatchObject({ email: 'asha@example.com', role: 'user' });
      expect(token).toBe(`token-for:${user.id}`);
    });

    it('ignores letter case and surrounding spaces in the email', async () => {
      const { user } = await auth.login({ email: '  ASHA@example.com ', password: asha.password });

      expect(user.email).toBe('asha@example.com');
    });

    it('gives a wrong password and an unknown email exactly the same error (A#1)', async () => {
      const wrongPassword = await auth.login({ email: asha.email, password: 'wrong' }).catch((e: unknown) => e);
      const unknownEmail = await auth.login({ email: 'nobody@example.com', password: 'x' }).catch((e: unknown) => e);

      expect(wrongPassword).toBeInstanceOf(UnauthenticatedError);
      expect(unknownEmail).toBeInstanceOf(UnauthenticatedError);
      expect(wrongPassword).toMatchObject({ code: 'INVALID_CREDENTIALS' });
      expect(unknownEmail).toEqual(wrongPassword);
    });

    it('still checks a password hash for an unknown email, so timing does not reveal which emails exist', async () => {
      await auth.login({ email: 'nobody@example.com', password: 'x' }).catch(() => undefined);

      expect(hasher.verifiedHashes).toHaveLength(1);
    });
  });

  describe('authenticate', () => {
    it('returns the user for a valid token, with the role read from the repository (A#21)', async () => {
      const { token, user } = await auth.register(asha);
      const stored = users.users.find((u) => u.id === user.id);
      if (stored) stored.role = 'admin';

      await expect(auth.authenticate(token)).resolves.toMatchObject({ id: user.id, role: 'admin' });
    });

    it('rejects an invalid token as UNAUTHENTICATED', async () => {
      await expect(auth.authenticate('garbage')).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    });

    it('rejects a valid token whose user no longer exists', async () => {
      await expect(auth.authenticate('token-for:00000000-0000-0000-0000-000000000000')).rejects.toBeInstanceOf(
        UnauthenticatedError,
      );
    });
  });
});
