import argon2 from 'argon2';
import type { PasswordHasher } from './password-hasher.js';

/**
 * argon2id with the library's defaults (a random salt per hash). Unlike bcrypt it has no
 * 72-byte input limit, so the full 128-character passwords from A#2 are hashed in full.
 */
export class Argon2PasswordHasher implements PasswordHasher {
  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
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
