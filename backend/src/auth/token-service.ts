export interface TokenService {
  /** A signed login token for the user. */
  issue(userId: string): Promise<string>;
  /** The user id the token was issued for, or undefined if it is invalid or expired. */
  verify(token: string): Promise<string | undefined>;
}
