export interface PasswordHasher {
  /** A salted hash, safe to store. */
  hash(password: string): Promise<string>;
  verify(hash: string, password: string): Promise<boolean>;
}
