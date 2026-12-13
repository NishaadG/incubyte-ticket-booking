import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Booking, BookingRepository, EventScope, NewBooking } from '../../../src/bookings/booking-repository.js';
import { BookingService } from '../../../src/bookings/booking-service.js';
import { ConflictError, NotFoundError } from '../../../src/domain/errors.js';
import type { Event } from '../../../src/events/event-repository.js';

const NOW = new Date('2027-01-15T10:00:00Z');
const HOUR = 60 * 60 * 1000;

/** Keeps events and bookings in memory; withEvent runs the work against one event. */
class InMemoryBookingRepository implements BookingRepository {
  events = new Map<string, Event>();
  bookings: Booking[] = [];

  withEvent<T>(eventId: string, work: (scope: EventScope) => Promise<T>): Promise<T> {
    const event = this.events.get(eventId);
    const scope: EventScope = {
      event: event && { ...event },
      takeSeats: (tickets) => {
        if (event) event.seatsAvailable -= tickets;
        return Promise.resolve();
      },
      createBooking: (booking: NewBooking) => {
        const created: Booking = { id: randomUUID(), eventId, status: 'confirmed', bookedAt: NOW, ...booking };
        this.bookings.push(created);
        return Promise.resolve(created);
      },
    };
    return work(scope);
  }
}

const event = (overrides: Partial<Event> = {}): Event => ({
  id: randomUUID(),
  code: 'COLDPLAY-27',
  name: 'Coldplay Live',
  venue: 'DY Patil Stadium',
  category: 'concert',
  startsAt: new Date(NOW.getTime() + 24 * HOUR),
  pricePaise: 250000,
  seatsAvailable: 5,
  ...overrides,
});

describe('BookingService.book', () => {
  let repo: InMemoryBookingRepository;
  let bookings: BookingService;
  const userId = randomUUID();

  beforeEach(() => {
    repo = new InMemoryBookingRepository();
    bookings = new BookingService(repo, () => NOW);
  });

  const add = (e: Event) => {
    repo.events.set(e.id, e);
    return e;
  };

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

    expect(repo.events.get(e.id)?.seatsAvailable).toBe(0);
  });

  it('refuses more tickets than seats available with 409 INSUFFICIENT_SEATS, changing nothing (S4-04)', async () => {
    const e = add(event({ seatsAvailable: 5 }));

    const attempt = bookings.book(userId, e.id, 6);

    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
    await expect(attempt).rejects.toMatchObject({ code: 'INSUFFICIENT_SEATS', errors: [{ field: 'tickets' }] });
    expect(repo.events.get(e.id)?.seatsAvailable).toBe(5);
    expect(repo.bookings).toHaveLength(0);
  });

  it.each([
    ['exactly now', 0],
    ['an hour ago', -HOUR],
  ])('refuses an event that started %s with 409 EVENT_STARTED, changing nothing (S4-05)', async (_l, offset) => {
    const e = add(event({ startsAt: new Date(NOW.getTime() + offset) }));

    await expect(bookings.book(userId, e.id, 1)).rejects.toMatchObject({ code: 'EVENT_STARTED' });
    expect(repo.events.get(e.id)?.seatsAvailable).toBe(5);
  });

  it('checks "started" before seats (A#18 order)', async () => {
    const e = add(event({ startsAt: new Date(NOW.getTime() - HOUR), seatsAvailable: 0 }));

    await expect(bookings.book(userId, e.id, 1)).rejects.toMatchObject({ code: 'EVENT_STARTED' });
  });

  it('returns 404 EVENT_NOT_FOUND when the event is missing or deleted (S4-06)', async () => {
    const attempt = bookings.book(userId, randomUUID(), 1);

    await expect(attempt).rejects.toBeInstanceOf(NotFoundError);
    await expect(attempt).rejects.toMatchObject({ code: 'EVENT_NOT_FOUND' });
  });

  it('keeps each booking separate, even for the same user and event (S4-07, A#12)', async () => {
    const e = add(event());

    const first = await bookings.book(userId, e.id, 1);
    const second = await bookings.book(userId, e.id, 1);

    expect(first.id).not.toBe(second.id);
    expect(repo.bookings).toHaveLength(2);
  });
});
