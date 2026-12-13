import { describe, expect, it } from 'vitest';
import { Argon2PasswordHasher, PRODUCTION_HASHING } from '../../../src/auth/argon2-password-hasher.js';
import { FAST_TEST_HASHING } from '../../support/fast-hashing.js';

describe('Argon2PasswordHasher cost', () => {
  it('uses the production cost by default: argon2id, 64 MiB memory, 3 passes, 4 lanes', async () => {
    expect(PRODUCTION_HASHING).toEqual({ memoryCost: 65536, timeCost: 3, parallelism: 4 });

    const hash = await new Argon2PasswordHasher().hash('correct horse');

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
  });

  it('uses the cost it is given, and the hash records it', async () => {
    const hash = await new Argon2PasswordHasher(FAST_TEST_HASHING).hash('correct horse');

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=1024,t=1,p=1\$/);
  });
});

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher(FAST_TEST_HASHING);

  it('produces an argon2id hash, never the password itself', async () => {
    const hash = await hasher.hash('correct horse');

    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain('correct horse');
  });

  it('salts every hash, so the same password gives different hashes (spec S2-07)', async () => {
    expect(await hasher.hash('correct horse')).not.toBe(await hasher.hash('correct horse'));
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hasher.hash('correct horse');

    await expect(hasher.verify(hash, 'correct horse')).resolves.toBe(true);
    await expect(hasher.verify(hash, 'wrong horse')).resolves.toBe(false);
  });

  it('treats a malformed stored hash as a mismatch rather than crashing', async () => {
    await expect(hasher.verify('not-a-hash', 'anything')).resolves.toBe(false);
  });
});
