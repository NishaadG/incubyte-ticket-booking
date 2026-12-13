import type { Kysely } from 'kysely';
import { isUuid } from '../db/postgres-errors.js';
import type { Database } from '../db/schema.js';
import type { Event } from '../events/event-repository.js';
import type { Booking, BookingRepository, EventScope, NewBooking } from './booking-repository.js';

const EVENT_COLUMNS = ['id', 'code', 'name', 'venue', 'category', 'startsAt', 'pricePaise', 'seatsAvailable'] as const;
const BOOKING_COLUMNS = ['id', 'userId', 'eventId', 'tickets', 'totalPricePaise', 'status', 'bookedAt'] as const;

export class KyselyBookingRepository implements BookingRepository {
  constructor(private readonly db: Kysely<Database>) {}

  /**
   * First version: a plain read-check-write with no transaction and no lock. It reads the
   * event, lets the service check it, then writes the seat count it computed. Correct for
   * one request at a time; the race test shows what happens when requests overlap.
   */
  async withEvent<T>(eventId: string, work: (scope: EventScope) => Promise<T>): Promise<T> {
    const event = isUuid(eventId) ? await this.findActiveEvent(eventId) : undefined;

    const scope: EventScope = {
      event,
      takeSeats: async (tickets) => {
        if (!event) throw new Error('takeSeats on a missing event');
        await this.db
          .updateTable('events')
          .set({ seatsAvailable: event.seatsAvailable - tickets })
          .where('id', '=', eventId)
          .execute();
      },
      createBooking: (booking: NewBooking): Promise<Booking> =>
        this.db
          .insertInto('bookings')
          .values({ ...booking, eventId })
          .returning(BOOKING_COLUMNS)
          .executeTakeFirstOrThrow(),
    };
    return work(scope);
  }

  private findActiveEvent(id: string): Promise<Event | undefined> {
    return this.db
      .selectFrom('events')
      .select(EVENT_COLUMNS)
      .where('id', '=', id)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
  }
}
