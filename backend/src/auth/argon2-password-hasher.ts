import argon2 from 'argon2';
import type { PasswordHasher } from './password-hasher.js';

/** How expensive each hash is: memory in KiB, passes over it, and parallel lanes. */
export interface HashingCost {
  memoryCost: number;
  timeCost: number;
  parallelism: number;
}

/**
 * The cost used in production: argon2id with 64 MiB, 3 passes and 4 lanes. It is set in
 * code rather than from an environment variable, so a missing or mistyped setting can never
 * weaken it. Only tests pass a cheaper cost, and a test checks the real startup path still
 * uses this one.
 */
export const PRODUCTION_HASHING: HashingCost = { memoryCost: 65536, timeCost: 3, parallelism: 4 };

/**
 * argon2id with a random salt per hash. Unlike bcrypt it has no 72-byte input limit, so the
 * full 128-character passwords from A#2 are hashed in full.
 */
export class Argon2PasswordHasher implements PasswordHasher {
  constructor(private readonly cost: HashingCost = PRODUCTION_HASHING) {}

  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id, ...this.cost });
  }

  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      // A malformed stored hash can't match any password.
      return false;
    }
  }
}
