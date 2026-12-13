import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Booking, LockedEvent } from '../../../src/bookings/booking-repository.js';
import { BookingService } from '../../../src/bookings/booking-service.js';
import { ConflictError, NotFoundError } from '../../../src/domain/errors.js';
import { InMemoryBookingRepository } from '../fakes/in-memory-booking-repository.js';

const NOW = new Date('2027-01-15T10:00:00Z');
const HOUR = 60 * 60 * 1000;

const event = (overrides: Partial<LockedEvent> = {}): LockedEvent => ({
  id: randomUUID(),
  code: 'COLDPLAY-27',
  name: 'Coldplay Live',
  venue: 'DY Patil Stadium',
  category: 'concert',
  startsAt: new Date(NOW.getTime() + 24 * HOUR),
  pricePaise: 250000,
  seatsAvailable: 5,
  deletedAt: null,
  ...overrides,
});

describe('BookingService', () => {
  let repo: InMemoryBookingRepository;
  let bookings: BookingService;
  const userId = randomUUID();

  beforeEach(() => {
    repo = new InMemoryBookingRepository([], [], () => NOW);
    bookings = new BookingService(repo, () => NOW);
  });

  const add = (e: LockedEvent) => {
    repo.events.push(e);
    return e;
  };
  const seatsOf = (e: LockedEvent) => repo.events.find((x) => x.id === e.id)?.seatsAvailable;

  describe('book', () => {
    it('creates a confirmed booking priced at the ticket price at booking time × tickets (S4-01)', async () => {
      const e = add(event());

      const result = await bookings.book(userId, e.id, 2);

      expect(result).toMatchObject({
        status: 'confirmed',
        tickets: 2,
        totalPricePaise: 500000,
        bookedAt: NOW,
        event: { id: e.id, code: 'COLDPLAY-27', name: 'Coldplay Live', startsAt: e.startsAt },
        eventCancelledByOrganiser: false,
      });
      expect(repo.bookings).toEqual([expect.objectContaining({ userId, eventId: e.id, tickets: 2 })]);
    });

    it('takes exactly the booked number of seats, down to 0 (S4-02)', async () => {
      const e = add(event({ seatsAvailable: 5 }));

      await bookings.book(userId, e.id, 2);
      await bookings.book(userId, e.id, 3);

      expect(seatsOf(e)).toBe(0);
    });

    it('refuses more tickets than seats available with 409 INSUFFICIENT_SEATS, changing nothing (S4-04)', async () => {
      const e = add(event({ seatsAvailable: 5 }));

      const attempt = bookings.book(userId, e.id, 6);

      await expect(attempt).rejects.toBeInstanceOf(ConflictError);
      await expect(attempt).rejects.toMatchObject({ code: 'INSUFFICIENT_SEATS', errors: [{ field: 'tickets' }] });
      expect(seatsOf(e)).toBe(5);
      expect(repo.bookings).toHaveLength(0);
    });

    it.each([
      ['exactly now', 0],
      ['an hour ago', -HOUR],
    ])('refuses an event that started %s with 409 EVENT_STARTED, changing nothing (S4-05)', async (_l, offset) => {
      const e = add(event({ startsAt: new Date(NOW.getTime() + offset) }));

      await expect(bookings.book(userId, e.id, 1)).rejects.toMatchObject({ code: 'EVENT_STARTED' });
      expect(seatsOf(e)).toBe(5);
    });

    it('checks "started" before seats (A#18 order)', async () => {
      const e = add(event({ startsAt: new Date(NOW.getTime() - HOUR), seatsAvailable: 0 }));

      await expect(bookings.book(userId, e.id, 1)).rejects.toMatchObject({ code: 'EVENT_STARTED' });
    });

    it('returns 404 EVENT_NOT_FOUND when the event is missing or deleted (S4-06)', async () => {
      const deleted = add(event({ deletedAt: new Date(NOW.getTime() - HOUR) }));

      await expect(bookings.book(userId, randomUUID(), 1)).rejects.toBeInstanceOf(NotFoundError);
      await expect(bookings.book(userId, deleted.id, 1)).rejects.toMatchObject({ code: 'EVENT_NOT_FOUND' });
    });

    it('keeps each booking separate, even for the same user and event (S4-07, A#12)', async () => {
      const e = add(event());

      const first = await bookings.book(userId, e.id, 1);
      const second = await bookings.book(userId, e.id, 1);

      expect(first.id).not.toBe(second.id);
      expect(repo.bookings).toHaveLength(2);
    });
  });

  describe('cancel', () => {
    const booked = async (e: LockedEvent, tickets = 2, owner = userId): Promise<Booking> => {
      const view = await bookings.book(owner, e.id, tickets);
      const booking = repo.bookings.find((b) => b.id === view.id);
      if (!booking) throw new Error('booking not stored');
      return booking;
    };

    it('cancels a confirmed booking and returns all its tickets to the seats (S4-14)', async () => {
      const e = add(event({ seatsAvailable: 5 }));
      const b = await booked(e, 2);

      const result = await bookings.cancel(userId, b.id);

      expect(result).toMatchObject({ id: b.id, status: 'cancelled', tickets: 2 });
      expect(seatsOf(e)).toBe(5);
    });

    it('leaves other bookings for the same event alone (S4-15)', async () => {
      const e = add(event({ seatsAvailable: 5 }));
      const mine = await booked(e, 1);
      const other = await booked(e, 1);

      await bookings.cancel(userId, mine.id);

      expect(repo.bookings.find((b) => b.id === other.id)?.status).toBe('confirmed');
      expect(seatsOf(e)).toBe(4);
    });

    it('refuses cancelling twice with 409 BOOKING_ALREADY_CANCELLED, returning no extra seats (S4-16)', async () => {
      const e = add(event({ seatsAvailable: 5 }));
      const b = await booked(e, 2);
      await bookings.cancel(userId, b.id);

      await expect(bookings.cancel(userId, b.id)).rejects.toMatchObject({ code: 'BOOKING_ALREADY_CANCELLED' });
      expect(seatsOf(e)).toBe(5);
    });

    it('refuses once the event has started with 409 EVENT_STARTED (S4-16)', async () => {
      const e = add(event({ seatsAvailable: 5 }));
      const b = await booked(e, 2);
      const stored = repo.events.find((x) => x.id === e.id);
      if (stored) stored.startsAt = new Date(NOW.getTime() - HOUR);

      await expect(bookings.cancel(userId, b.id)).rejects.toMatchObject({ code: 'EVENT_STARTED' });
      expect(repo.bookings[0]?.status).toBe('confirmed');
    });

    it("answers someone else's booking exactly like an unknown one: 404, even when it is cancelled or started (S4-17, A#20)", async () => {
      const e = add(event({ seatsAvailable: 5 }));
      const theirs = await booked(e, 1, randomUUID());
      const unknown = await bookings.cancel(userId, randomUUID()).catch((err: unknown) => err);

      const asStranger = await bookings.cancel(userId, theirs.id).catch((err: unknown) => err);
      theirs.status = 'cancelled';
      const whenCancelled = await bookings.cancel(userId, theirs.id).catch((err: unknown) => err);

      expect(unknown).toBeInstanceOf(NotFoundError);
      expect(unknown).toMatchObject({ code: 'BOOKING_NOT_FOUND' });
      expect(asStranger).toEqual(unknown);
      expect(whenCancelled).toEqual(unknown);
    });
  });

  describe('listForUser (My Bookings)', () => {
    it("returns all of the user's bookings, cancelled ones too, newest first, and nobody else's (S4-20)", async () => {
      const e = add(event());
      repo.bookings.push(
        {
          id: 'old',
          userId,
          eventId: e.id,
          tickets: 1,
          totalPricePaise: 1,
          status: 'cancelled',
          bookedAt: new Date(1000),
        },
        {
          id: 'new',
          userId,
          eventId: e.id,
          tickets: 1,
          totalPricePaise: 1,
          status: 'confirmed',
          bookedAt: new Date(2000),
        },
        {
          id: 'theirs',
          userId: 'someone-else',
          eventId: e.id,
          tickets: 1,
          totalPricePaise: 1,
          status: 'confirmed',
          bookedAt: new Date(3000),
        },
      );

      const mine = await bookings.listForUser(userId);

      expect(mine.map((b) => [b.id, b.status])).toEqual([
        ['new', 'confirmed'],
        ['old', 'cancelled'],
      ]);
    });

    it('marks bookings whose event was deleted before it started, and only those (S4-22, A#16)', async () => {
      const start = new Date(NOW.getTime() + HOUR);
      const cancelledByOrganiser = add(event({ startsAt: start, deletedAt: new Date(start.getTime() - 1) }));
      const deletedAfterStart = add(event({ startsAt: start, deletedAt: new Date(start.getTime() + 1) }));
      const notDeleted = add(event({ startsAt: start }));
      for (const [i, e] of [cancelledByOrganiser, deletedAfterStart, notDeleted].entries()) {
        repo.bookings.push({
          id: `b${i}`,
          userId,
          eventId: e.id,
          tickets: 1,
          totalPricePaise: 1,
          status: 'cancelled',
          bookedAt: new Date(i),
        });
      }

      const flags = Object.fromEntries(
        (await bookings.listForUser(userId)).map((b) => [b.id, b.eventCancelledByOrganiser]),
      );

      expect(flags).toEqual({ b0: true, b1: false, b2: false });
    });

    it("includes a deleted event's details (S4-21)", async () => {
      const e = add(event({ name: 'Gone Event', deletedAt: NOW }));
      repo.bookings.push({
        id: 'b',
        userId,
        eventId: e.id,
        tickets: 1,
        totalPricePaise: 1,
        status: 'cancelled',
        bookedAt: NOW,
      });

      expect((await bookings.listForUser(userId))[0]?.event).toMatchObject({ id: e.id, name: 'Gone Event' });
    });
  });
});
