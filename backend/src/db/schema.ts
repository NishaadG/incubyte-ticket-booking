import type { ColumnType, Generated, Selectable } from 'kysely';

/**
 * Table types for Kysely, in camelCase (the database columns are snake_case).
 * These must match what the migrations create.
 */
export interface Database {
  users: UsersTable;
  events: EventsTable;
}

export const CATEGORIES = ['concert', 'conference', 'sports', 'theatre'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface EventsTable {
  id: Generated<string>;
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: Date;
  pricePaise: number;
  seatsAvailable: number;
  deletedAt: ColumnType<Date | null, Date | null | undefined, Date | null>;
  createdAt: Generated<Date>;
}

export type EventRow = Selectable<EventsTable>;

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
