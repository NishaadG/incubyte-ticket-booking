import { randomUUID } from 'node:crypto';
import { ConflictError, UnauthenticatedError } from '../domain/errors.js';
import type { PasswordHasher } from './password-hasher.js';
import type { TokenService } from './token-service.js';
import { EmailTakenError, type PublicUser, type User, type UserRepository } from './user-repository.js';

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface AuthResult {
  token: string;
  user: PublicUser;
}

/** The authenticated caller, as the rest of the app sees them. The role is always fresh from the database. */
export type CurrentUser = PublicUser;

const invalidCredentials = () =>
  new UnauthenticatedError({
    code: 'INVALID_CREDENTIALS',
    title: 'Invalid email or password',
    detail: 'The email or password is incorrect.',
  });

const unauthenticated = () =>
  new UnauthenticatedError({
    code: 'UNAUTHENTICATED',
    title: 'Login required',
    detail: 'A valid login token is required.',
  });

/** Registration, login and token checks (ASSUMPTIONS #1, #2, #13, #21, #26). */
export class AuthService {
  /**
   * Compared against when the email is unknown, so that login does the same work as a wrong
   * password and response timing doesn't reveal which emails are registered. Made by the same
   * hasher on first use, so it always has the same cost as real hashes.
   */
  private noSuchUserHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register({ name, email, password }: RegisterInput): Promise<AuthResult> {
    const passwordHash = await this.hasher.hash(password);
    try {
      const user = await this.users.create({ name, email: normaliseEmail(email), passwordHash });
      return await this.loggedIn(user);
    } catch (error) {
      if (error instanceof EmailTakenError) {
        throw new ConflictError({
          code: 'EMAIL_TAKEN',
          title: 'Email already registered',
          detail: 'An account with this email already exists.',
          errors: [{ field: 'email', message: 'Already registered.' }],
        });
      }
      throw error;
    }
  }

  async login({ email, password }: LoginInput): Promise<AuthResult> {
    const user = await this.users.findByEmail(normaliseEmail(email));
    const passwordMatches = await this.hasher.verify(user?.passwordHash ?? (await this.dummyHash()), password);
    if (!user || !passwordMatches) throw invalidCredentials();
    return this.loggedIn(user);
  }

  /** The user a token belongs to, with their current role. Throws UNAUTHENTICATED otherwise. */
  async authenticate(token: string): Promise<CurrentUser> {
    const userId = await this.tokens.verify(token);
    const user = userId === undefined ? undefined : await this.users.findById(userId);
    if (!user) throw unauthenticated();
    return toPublicUser(user);
  }

  private dummyHash(): Promise<string> {
    this.noSuchUserHash ??= this.hasher.hash(randomUUID());
    return this.noSuchUserHash;
  }

  private async loggedIn(user: User): Promise<AuthResult> {
    return { token: await this.tokens.issue(user.id), user: toPublicUser(user) };
  }
}

function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

function toPublicUser({ id, name, email, role }: User): PublicUser {
  return { id, name, email, role };
}
