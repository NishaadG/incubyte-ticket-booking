import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '../../src/db/schema.js';

const DAY = 24 * 60 * 60 * 1000;

/**
 * Inserts an event straight into the database. This bypasses the API's rules, so tests can
 * set up states the API wouldn't create, such as an event that has already started.
 */
export async function insertEvent(
  db: Kysely<Database>,
  overrides: Partial<{
    code: string;
    startsAt: Date;
    pricePaise: number;
    seatsAvailable: number;
    deletedAt: Date;
  }> = {},
): Promise<{ id: string }> {
  return db
    .insertInto('events')
    .values({
      code: `E-${randomUUID().slice(0, 8)}`.toUpperCase(),
      name: 'Test Event',
      venue: 'Test Venue',
      category: 'concert',
      startsAt: new Date(Date.now() + 30 * DAY),
      pricePaise: 250000,
      seatsAvailable: 5,
      ...overrides,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
}

export async function seatsOf(db: Kysely<Database>, eventId: string): Promise<number> {
  const row = await db
    .selectFrom('events')
    .select('seatsAvailable')
    .where('id', '=', eventId)
    .executeTakeFirstOrThrow();
  return row.seatsAvailable;
}
