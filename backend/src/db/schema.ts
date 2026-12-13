import type { ColumnType, Generated, Selectable } from 'kysely';

/**
 * Table types for Kysely, in camelCase (the database columns are snake_case).
 * These must match what the migrations create.
 */
export interface Database {
  users: UsersTable;
}

export type Role = 'user' | 'admin';

export interface UsersTable {
  id: Generated<string>;
  name: string;
  email: string;
  passwordHash: string;
  role: ColumnType<Role, Role | undefined, Role>;
  createdAt: Generated<Date>;
}

export type UserRow = Selectable<UsersTable>;
