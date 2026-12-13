import { decodeJwt, decodeProtectedHeader, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { JwtTokenService } from '../../../src/auth/jwt-token-service.js';

const SECRET = 's'.repeat(32);
const USER_ID = '5f0c6f2e-1d1a-4c55-9a52-2a4a4d1b9c11';
const T0 = new Date('2027-01-15T10:00:00Z');

function serviceAt(now: Date, secret = SECRET) {
  return new JwtTokenService({ secret, expiresInSeconds: 3600, now: () => now });
}

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

describe('JwtTokenService', () => {
  it('issues an HS256 token containing only sub, iat and exp, expiring after the configured time (A#21)', async () => {
    const token = await serviceAt(T0).issue(USER_ID);

    expect(decodeProtectedHeader(token).alg).toBe('HS256');
    const payload = decodeJwt(token);
    expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'sub']);
    expect(payload.sub).toBe(USER_ID);
    expect(payload.iat).toBe(T0.getTime() / 1000);
    expect(payload.exp).toBe(T0.getTime() / 1000 + 3600);
  });

  it('verifies its own token and returns the user id', async () => {
    const token = await serviceAt(T0).issue(USER_ID);

    await expect(serviceAt(new Date(T0.getTime() + 60_000)).verify(token)).resolves.toBe(USER_ID);
  });

  it('rejects an expired token', async () => {
    const token = await serviceAt(T0).issue(USER_ID);

    await expect(serviceAt(new Date(T0.getTime() + 3601_000)).verify(token)).resolves.toBeUndefined();
  });

  it('rejects a token whose payload was tampered with', async () => {
    const [header, , signature] = (await serviceAt(T0).issue(USER_ID)).split('.');
    const forged = `${header}.${base64url({ sub: 'someone-else', iat: 1, exp: 9999999999 })}.${signature}`;

    await expect(serviceAt(T0).verify(forged)).resolves.toBeUndefined();
  });

  it('rejects a token signed with a different secret', async () => {
    const token = await serviceAt(T0, 'x'.repeat(32)).issue(USER_ID);

    await expect(serviceAt(T0).verify(token)).resolves.toBeUndefined();
  });

  it('rejects an unsigned token with alg "none"', async () => {
    const unsigned = `${base64url({ alg: 'none', typ: 'JWT' })}.${base64url({ sub: USER_ID, iat: 1, exp: 9999999999 })}.`;

    await expect(serviceAt(T0).verify(unsigned)).resolves.toBeUndefined();
  });

  it('rejects a token using any algorithm other than HS256, even with the right secret', async () => {
    const hs512 = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS512' })
      .setSubject(USER_ID)
      .setIssuedAt(T0)
      .setExpirationTime(new Date(T0.getTime() + 3600_000))
      .sign(new TextEncoder().encode(SECRET));

    await expect(serviceAt(T0).verify(hs512)).resolves.toBeUndefined();
  });

  it('rejects a correctly signed token with no subject', async () => {
    const noSubject = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt(T0)
      .setExpirationTime(new Date(T0.getTime() + 3600_000))
      .sign(new TextEncoder().encode(SECRET));

    await expect(serviceAt(T0).verify(noSubject)).resolves.toBeUndefined();
  });

  it('rejects text that is not a token at all', async () => {
    await expect(serviceAt(T0).verify('not-a-token')).resolves.toBeUndefined();
  });
});
