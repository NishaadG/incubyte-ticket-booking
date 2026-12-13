import type { Kysely, Transaction } from 'kysely';
import { isUuid } from '../db/postgres-errors.js';
import type { Database } from '../db/schema.js';
import type { Event } from '../events/event-repository.js';
import type { Booking, BookingRepository, EventScope, NewBooking } from './booking-repository.js';

const EVENT_COLUMNS = ['id', 'code', 'name', 'venue', 'category', 'startsAt', 'pricePaise', 'seatsAvailable'] as const;
const BOOKING_COLUMNS = ['id', 'userId', 'eventId', 'tickets', 'totalPricePaise', 'status', 'bookedAt'] as const;

/** Reads a non-deleted event and locks its row until the transaction ends. */
function lockActiveEvent(trx: Transaction<Database>, id: string): Promise<Event | undefined> {
  return trx
    .selectFrom('events')
    .select(EVENT_COLUMNS)
    .where('id', '=', id)
    .where('deletedAt', 'is', null)
    .forUpdate()
    .executeTakeFirst();
}

export class KyselyBookingRepository implements BookingRepository {
  constructor(private readonly db: Kysely<Database>) {}

  /**
   * Runs `work` in one transaction holding a lock on the event's row (ASSUMPTIONS #18):
   *  1. lock the event row with SELECT … FOR UPDATE, so any other operation on the same
   *     event waits here until this one commits;
   *  2. let the service check the rules against that locked, current row;
   *  3. change seats by a fixed amount (seats_available - n), never by writing a value
   *     computed from an earlier read;
   *  4. commit, releasing the lock. If anything throws, everything is rolled back.
   * Locks are always taken event first, then bookings, to rule out deadlocks.
   */
  async withEvent<T>(eventId: string, work: (scope: EventScope) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(async (trx) => {
      const event = isUuid(eventId) ? await lockActiveEvent(trx, eventId) : undefined;

      const scope: EventScope = {
        event,
        takeSeats: async (tickets) => {
          await trx
            .updateTable('events')
            .set((eb) => ({ seatsAvailable: eb('seatsAvailable', '-', tickets) }))
            .where('id', '=', eventId)
            .execute();
        },
        createBooking: (booking: NewBooking): Promise<Booking> =>
          trx
            .insertInto('bookings')
            .values({ ...booking, eventId })
            .returning(BOOKING_COLUMNS)
            .executeTakeFirstOrThrow(),
      };
      return work(scope);
    });
  }
}
