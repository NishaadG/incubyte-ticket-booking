import type { Kysely } from 'kysely';
import type { Database } from '../db/schema.js';
import { isUniqueViolation, isUuid } from '../db/postgres-errors.js';
import { EmailTakenError, type NewUser, type User, type UserRepository } from './user-repository.js';

const USER_COLUMNS = ['id', 'name', 'email', 'passwordHash', 'role'] as const;

export class KyselyUserRepository implements UserRepository {
  constructor(private readonly db: Kysely<Database>) {}

  findByEmail(email: string): Promise<User | undefined> {
    return this.db
      .selectFrom('users')
      .select(USER_COLUMNS)
      .where((eb) => eb(eb.fn('lower', ['email']), '=', email.toLowerCase()))
      .executeTakeFirst();
  }

  async findById(id: string): Promise<User | undefined> {
    if (!isUuid(id)) return undefined;
    return this.db.selectFrom('users').select(USER_COLUMNS).where('id', '=', id).executeTakeFirst();
  }

  async create(user: NewUser): Promise<User> {
    try {
      return await this.db.insertInto('users').values(user).returning(USER_COLUMNS).executeTakeFirstOrThrow();
    } catch (error) {
      if (isUniqueViolation(error, 'users_email_unique')) throw new EmailTakenError();
      throw error;
    }
  }
}
