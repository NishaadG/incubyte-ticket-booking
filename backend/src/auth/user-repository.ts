import type { Role } from '../db/schema.js';

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
}

export type NewUser = Pick<User, 'name' | 'email' | 'passwordHash'>;

/** The user as the API shows it: never the password hash. */
export type PublicUser = Pick<User, 'id' | 'name' | 'email' | 'role'>;

/** Thrown by `create` when the email is already registered, whatever its letter case. */
export class EmailTakenError extends Error {
  constructor() {
    super('Email already registered');
    this.name = 'EmailTakenError';
  }
}

export interface UserRepository {
  findByEmail(email: string): Promise<User | undefined>;
  findById(id: string): Promise<User | undefined>;
  /** Creates a normal user. Rejects with EmailTakenError on a duplicate email. */
  create(user: NewUser): Promise<User>;
}
