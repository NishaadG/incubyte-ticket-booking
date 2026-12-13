import { randomUUID } from 'node:crypto';
import type {
  Booking,
  BookingRepository,
  BookingWithEvent,
  EventScope,
  LockedEvent,
  NewBooking,
} from '../../../src/bookings/booking-repository.js';

/**
 * In-memory stand-in for the booking repository. Events and bookings live in plain arrays
 * the tests can inspect. It behaves like the real one except for locking, which only the
 * API tests against PostgreSQL can prove.
 */
export class InMemoryBookingRepository implements BookingRepository {
  constructor(
    readonly events: LockedEvent[] = [],
    readonly bookings: Booking[] = [],
    private readonly now: () => Date = () => new Date(),
  ) {}

  withEvent<T>(eventId: string, work: (scope: EventScope) => Promise<T>): Promise<T> {
    const stored = this.events.find((e) => e.id === eventId);
    const bookingsOfEvent = () => this.bookings.filter((b) => b.eventId === eventId);
    const scope: EventScope = {
      event: stored && { ...stored },
      takeSeats: (n) => {
        if (stored) stored.seatsAvailable -= n;
        return Promise.resolve();
      },
      addSeats: (n) => {
        if (stored) stored.seatsAvailable += n;
        return Promise.resolve();
      },
      createBooking: (b: NewBooking) => {
        const created: Booking = { id: randomUUID(), eventId, status: 'confirmed', bookedAt: this.now(), ...b };
        this.bookings.push(created);
        return Promise.resolve({ ...created });
      },
      lockBooking: (id) => Promise.resolve(bookingsOfEvent().find((b) => b.id === id)),
      cancelBooking: (id) => {
        const booking = bookingsOfEvent().find((b) => b.id === id);
        if (!booking) return Promise.reject(new Error('no such booking'));
        booking.status = 'cancelled';
        return Promise.resolve({ ...booking });
      },
      cancelConfirmedBookings: () => {
        const confirmed = bookingsOfEvent().filter((b) => b.status === 'confirmed');
        for (const b of confirmed) b.status = 'cancelled';
        return Promise.resolve(confirmed.reduce((sum, b) => sum + b.tickets, 0));
      },
      markDeleted: (at) => {
        if (stored) stored.deletedAt = at;
        return Promise.resolve();
      },
    };
    return work(scope);
  }

  findForUser(bookingId: string, userId: string): Promise<Booking | undefined> {
    return Promise.resolve(this.bookings.find((b) => b.id === bookingId && b.userId === userId));
  }

  listForUser(userId: string): Promise<BookingWithEvent[]> {
    const rows = this.bookings
      .filter((b) => b.userId === userId)
      .sort((a, b) => b.bookedAt.getTime() - a.bookedAt.getTime())
      .map((booking) => ({ booking, event: this.events.find((e) => e.id === booking.eventId) }))
      .filter((row): row is BookingWithEvent => row.event !== undefined);
    return Promise.resolve(rows);
  }
}
