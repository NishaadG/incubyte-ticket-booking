import type { Kysely, Transaction } from 'kysely';
import { isUuid } from '../db/postgres-errors.js';
import type { Database } from '../db/schema.js';
import type {
  Booking,
  BookingRepository,
  BookingWithEvent,
  EventScope,
  LockedEvent,
  NewBooking,
} from './booking-repository.js';

const EVENT_COLUMNS = [
  'id',
  'code',
  'name',
  'venue',
  'category',
  'startsAt',
  'pricePaise',
  'seatsAvailable',
  'deletedAt',
] as const;
const BOOKING_COLUMNS = ['id', 'userId', 'eventId', 'tickets', 'totalPricePaise', 'status', 'bookedAt'] as const;

/** Reads an event (deleted or not) and locks its row until the transaction ends. */
function lockEvent(trx: Transaction<Database>, id: string): Promise<LockedEvent | undefined> {
  return trx.selectFrom('events').select(EVENT_COLUMNS).where('id', '=', id).forUpdate().executeTakeFirst();
}

export class KyselyBookingRepository implements BookingRepository {
  constructor(private readonly db: Kysely<Database>) {}

  /**
   * Runs `work` in one transaction holding a lock on the event's row (ASSUMPTIONS #18):
   *  1. lock the event row with SELECT … FOR UPDATE, so any other operation on the same
   *     event waits here until this one commits;
   *  2. let the service check the rules against that locked, current row;
   *  3. change seats by a fixed amount (seats_available ± n), never by writing a value
   *     computed from an earlier read;
   *  4. commit, releasing the lock. If anything throws, everything is rolled back.
   * Every operation locks the event row first and only then booking rows, so two
   * operations can never each hold a lock the other is waiting for (no deadlocks).
   */
  async withEvent<T>(eventId: string, work: (scope: EventScope) => Promise<T>): Promise<T> {
    return this.db.transaction().execute(async (trx) => {
      const event = isUuid(eventId) ? await lockEvent(trx, eventId) : undefined;
      const changeSeats = (delta: number) =>
        trx
          .updateTable('events')
          .set((eb) => ({ seatsAvailable: eb('seatsAvailable', '+', delta) }))
          .where('id', '=', eventId)
          .execute();

      const scope: EventScope = {
        event,
        takeSeats: async (tickets) => {
          await changeSeats(-tickets);
        },
        addSeats: async (seats) => {
          if (seats !== 0) await changeSeats(seats);
        },
        createBooking: (booking: NewBooking): Promise<Booking> =>
          trx
            .insertInto('bookings')
            .values({ ...booking, eventId })
            .returning(BOOKING_COLUMNS)
            .executeTakeFirstOrThrow(),
        lockBooking: (bookingId) =>
          trx
            .selectFrom('bookings')
            .select(BOOKING_COLUMNS)
            .where('id', '=', bookingId)
            .where('eventId', '=', eventId)
            .forUpdate()
            .executeTakeFirst(),
        cancelBooking: (bookingId, at) =>
          trx
            .updateTable('bookings')
            .set({ status: 'cancelled', cancelledAt: at })
            .where('id', '=', bookingId)
            .returning(BOOKING_COLUMNS)
            .executeTakeFirstOrThrow(),
        cancelConfirmedBookings: async (at) => {
          const cancelled = await trx
            .updateTable('bookings')
            .set({ status: 'cancelled', cancelledAt: at })
            .where('eventId', '=', eventId)
            .where('status', '=', 'confirmed')
            .returning('tickets')
            .execute();
          return cancelled.reduce((sum, row) => sum + row.tickets, 0);
        },
        markDeleted: async (at) => {
          await trx.updateTable('events').set({ deletedAt: at }).where('id', '=', eventId).execute();
        },
      };
      return work(scope);
    });
  }

  async findForUser(bookingId: string, userId: string): Promise<Booking | undefined> {
    if (!isUuid(bookingId)) return undefined;
    return this.db
      .selectFrom('bookings')
      .select(BOOKING_COLUMNS)
      .where('id', '=', bookingId)
      .where('userId', '=', userId)
      .executeTakeFirst();
  }

  async listForUser(userId: string): Promise<BookingWithEvent[]> {
    const rows = await this.db
      .selectFrom('bookings')
      .innerJoin('events', 'events.id', 'bookings.eventId')
      .select([
        'bookings.id as id',
        'bookings.userId as userId',
        'bookings.eventId as eventId',
        'bookings.tickets as tickets',
        'bookings.totalPricePaise as totalPricePaise',
        'bookings.status as status',
        'bookings.bookedAt as bookedAt',
        'events.code as code',
        'events.name as name',
        'events.venue as venue',
        'events.category as category',
        'events.startsAt as startsAt',
        'events.pricePaise as pricePaise',
        'events.seatsAvailable as seatsAvailable',
        'events.deletedAt as deletedAt',
      ])
      .where('bookings.userId', '=', userId)
      .orderBy('bookings.bookedAt', 'desc')
      .orderBy('bookings.id', 'asc')
      .execute();

    return rows.map(({ id, userId: owner, eventId, tickets, totalPricePaise, status, bookedAt, ...event }) => ({
      booking: { id, userId: owner, eventId, tickets, totalPricePaise, status, bookedAt },
      event: { id: eventId, ...event },
    }));
  }
}
