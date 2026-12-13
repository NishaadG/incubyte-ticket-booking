import { jwtVerify, SignJWT } from 'jose';
import type { TokenService } from './token-service.js';

export interface JwtTokenServiceOptions {
  secret: string;
  expiresInSeconds: number;
  /** Injected so tests can control expiry; defaults to the real clock. */
  now?: () => Date;
}

const ALGORITHM = 'HS256';

/**
 * Login tokens (ASSUMPTIONS #21): HS256 JWTs holding only the user id (`sub`), `iat` and
 * `exp`. Verification accepts HS256 only, so `alg: none` and other algorithms are refused.
 */
export class JwtTokenService implements TokenService {
  private readonly key: Uint8Array;
  private readonly expiresInSeconds: number;
  private readonly now: () => Date;

  constructor({ secret, expiresInSeconds, now = () => new Date() }: JwtTokenServiceOptions) {
    this.key = new TextEncoder().encode(secret);
    this.expiresInSeconds = expiresInSeconds;
    this.now = now;
  }

  issue(userId: string): Promise<string> {
    const issuedAt = Math.floor(this.now().getTime() / 1000);
    return new SignJWT({})
      .setProtectedHeader({ alg: ALGORITHM })
      .setSubject(userId)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + this.expiresInSeconds)
      .sign(this.key);
  }

  async verify(token: string): Promise<string | undefined> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: [ALGORITHM],
        currentDate: this.now(),
        requiredClaims: ['sub', 'exp'],
      });
      return payload.sub;
    } catch {
      return undefined;
    }
  }
}
