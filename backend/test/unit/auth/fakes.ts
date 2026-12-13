import { randomUUID } from 'node:crypto';
import type { NewUser, User, UserRepository } from '../../../src/auth/user-repository.js';
import type { PasswordHasher } from '../../../src/auth/password-hasher.js';
import type { TokenService } from '../../../src/auth/token-service.js';
import { EmailTakenError } from '../../../src/auth/user-repository.js';

/** Behaves like the real repository, including refusing duplicate emails regardless of case. */
export class InMemoryUserRepository implements UserRepository {
  readonly users: User[] = [];

  findByEmail(email: string): Promise<User | undefined> {
    return Promise.resolve(this.users.find((u) => u.email.toLowerCase() === email.toLowerCase()));
  }

  findById(id: string): Promise<User | undefined> {
    return Promise.resolve(this.users.find((u) => u.id === id));
  }

  create(user: NewUser): Promise<User> {
    if (this.users.some((u) => u.email.toLowerCase() === user.email.toLowerCase())) {
      return Promise.reject(new EmailTakenError());
    }
    const created: User = { id: randomUUID(), role: 'user', ...user };
    this.users.push(created);
    return Promise.resolve(created);
  }
}

/** Readable stand-in for argon2: "hashed:<password>". */
export class FakePasswordHasher implements PasswordHasher {
  readonly verifiedHashes: string[] = [];

  hash(password: string): Promise<string> {
    return Promise.resolve(`hashed:${password}`);
  }

  verify(hash: string, password: string): Promise<boolean> {
    this.verifiedHashes.push(hash);
    return Promise.resolve(hash === `hashed:${password}`);
  }
}

/** Tokens are "token-for:<userId>"; anything else is invalid. */
export class FakeTokenService implements TokenService {
  issue(userId: string): Promise<string> {
    return Promise.resolve(`token-for:${userId}`);
  }

  verify(token: string): Promise<string | undefined> {
    return Promise.resolve(token.startsWith('token-for:') ? token.slice('token-for:'.length) : undefined);
  }
}
