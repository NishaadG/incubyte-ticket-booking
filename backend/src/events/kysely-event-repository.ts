import type { Kysely } from 'kysely';
import { isUniqueViolation, isUuid } from '../db/postgres-errors.js';
import type { Database } from '../db/schema.js';
import {
  EventCodeTakenError,
  type Event,
  type EventPatch,
  type EventQuery,
  type EventRepository,
  type NewEvent,
} from './event-repository.js';

const EVENT_COLUMNS = ['id', 'code', 'name', 'venue', 'category', 'startsAt', 'pricePaise', 'seatsAvailable'] as const;

export class KyselyEventRepository implements EventRepository {
  constructor(private readonly db: Kysely<Database>) {}

  create(event: NewEvent): Promise<Event> {
    return translateCodeClash(() =>
      this.db.insertInto('events').values(event).returning(EVENT_COLUMNS).executeTakeFirstOrThrow(),
    );
  }

  async findActive(id: string): Promise<Event | undefined> {
    if (!isUuid(id)) return undefined;
    return this.db
      .selectFrom('events')
      .select(EVENT_COLUMNS)
      .where('id', '=', id)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
  }

  async update(id: string, patch: EventPatch): Promise<Event | undefined> {
    if (!isUuid(id)) return undefined;
    return translateCodeClash(() =>
      this.db
        .updateTable('events')
        .set(patch)
        .where('id', '=', id)
        .where('deletedAt', 'is', null)
        .returning(EVENT_COLUMNS)
        .executeTakeFirst(),
    );
  }

  async softDelete(id: string, at: Date): Promise<boolean> {
    if (!isUuid(id)) return false;
    const result = await this.db
      .updateTable('events')
      .set({ deletedAt: at })
      .where('id', '=', id)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
    return result.numUpdatedRows > 0n;
  }

  list(q: EventQuery): Promise<Event[]> {
    let query = this.db.selectFrom('events').select(EVENT_COLUMNS).where('deletedAt', 'is', null);

    if (!q.includePast) query = query.where('startsAt', '>', q.now);
    if (q.name !== undefined) query = query.where('name', 'ilike', containsPattern(q.name));
    if (q.venue !== undefined) query = query.where('venue', 'ilike', containsPattern(q.venue));
    if (q.category !== undefined) query = query.where('category', '=', q.category);
    if (q.from !== undefined) query = query.where('startsAt', '>=', q.from);
    if (q.to !== undefined) query = query.where('startsAt', '<=', q.to);
    if (q.minPricePaise !== undefined) query = query.where('pricePaise', '>=', q.minPricePaise);
    if (q.maxPricePaise !== undefined) query = query.where('pricePaise', '<=', q.maxPricePaise);

    return query.orderBy('startsAt', 'asc').orderBy('name', 'asc').execute();
  }
}

/** "Contains" for ILIKE, with %, _ and \ escaped so they match literally (PostgreSQL's default escape is \). */
function containsPattern(text: string): string {
  return `%${text.replaceAll(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

async function translateCodeClash<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (isUniqueViolation(error, 'events_code_unique')) throw new EventCodeTakenError();
    throw error;
  }
}
