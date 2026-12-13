import type { HashingCost } from '../../src/auth/argon2-password-hasher.js';

/**
 * Deliberately weak argon2 settings so tests that register users stay fast. Test-only:
 * production uses PRODUCTION_HASHING, and test/api/auth/production-hashing.test.ts
 * fails if the real startup path ever stops doing so.
 */
export const FAST_TEST_HASHING: HashingCost = { memoryCost: 1024, timeCost: 1, parallelism: 1 };
