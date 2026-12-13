import { ConflictError, NotFoundError } from '../domain/errors.js';
import type { Event } from '../events/event-repository.js';
import type { Clock } from '../events/event-service.js';
import type { Booking, BookingRepository, LockedEvent } from './booking-repository.js';

/** A booking as the API shows it: with the event's details (A#11, A#16). */
export interface BookingView extends Omit<Booking, 'userId' | 'eventId'> {
  event: Pick<Event, 'id' | 'code' | 'name' | 'venue' | 'category' | 'startsAt'>;
  /** True when the event was deleted before it started (A#16). */
  eventCancelledByOrganiser: boolean;
}

const eventNotFound = () =>
  new NotFoundError({ code: 'EVENT_NOT_FOUND', title: 'Event not found', detail: 'No such event.' });

const bookingNotFound = () =>
  new NotFoundError({ code: 'BOOKING_NOT_FOUND', title: 'Booking not found', detail: 'No such booking.' });

export const eventStarted = (detail: string) =>
  new ConflictError({ code: 'EVENT_STARTED', title: 'Event has already started', detail });

const insufficientSeats = (available: number) =>
  new ConflictError({
    code: 'INSUFFICIENT_SEATS',
    title: 'Not enough seats',
    detail: `Only ${available} seat${available === 1 ? '' : 's'} left.`,
    errors: [{ field: 'tickets', message: `At most ${available}.` }],
  });

const alreadyCancelled = () =>
  new ConflictError({
    code: 'BOOKING_ALREADY_CANCELLED',
    title: 'Booking already cancelled',
    detail: 'This booking has already been cancelled.',
  });

/** Booking, cancelling and listing tickets (brief business rules; ASSUMPTIONS #3, #11, #12, #15–#18, #20). */
export class BookingService {
  constructor(
    private readonly bookings: BookingRepository,
    private readonly now: Clock,
  ) {}

  /** `tickets` is already a whole number of at least 1 (checked at the HTTP edge). */
  book(userId: string, eventId: string, tickets: number): Promise<BookingView> {
    return this.bookings.withEvent(eventId, async (scope) => {
      const { event } = scope;
      // Checked in A#18's order: deleted (or missing), then started, then seats.
      if (!event || event.deletedAt !== null) throw eventNotFound();
      if (event.startsAt <= this.now()) throw eventStarted("Tickets can't be booked once the event has started.");
      if (tickets > event.seatsAvailable) throw insufficientSeats(event.seatsAvailable);

      await scope.takeSeats(tickets);
      const booking = await scope.createBooking({ userId, tickets, totalPricePaise: event.pricePaise * tickets });
      return toView(booking, event);
    });
  }

  /**
   * Cancels one of the user's own bookings, in A#20's order: find it by id and user (404 for
   * anyone else's, so nothing leaks), then lock the event and the booking, and only then check
   * its state (409).
   */
  async cancel(userId: string, bookingId: string): Promise<BookingView> {
    const owned = await this.bookings.findForUser(bookingId, userId);
    if (!owned) throw bookingNotFound();

    return this.bookings.withEvent(owned.eventId, async (scope) => {
      const booking = await scope.lockBooking(bookingId);
      const { event } = scope;
      if (!booking || !event) throw bookingNotFound();
      if (booking.status === 'cancelled') throw alreadyCancelled();
      if (event.startsAt <= this.now()) throw eventStarted("Bookings can't be cancelled once the event has started.");

      const cancelled = await scope.cancelBooking(booking.id, this.now());
      await scope.addSeats(booking.tickets);
      return toView(cancelled, event);
    });
  }

  /** My Bookings: every booking of the user, cancelled ones too, newest first (A#11). */
  async listForUser(userId: string): Promise<BookingView[]> {
    const rows = await this.bookings.listForUser(userId);
    return rows.map(({ booking, event }) => toView(booking, event));
  }
}

function toView({ id, tickets, totalPricePaise, status, bookedAt }: Booking, event: LockedEvent): BookingView {
  const { code, name, venue, category, startsAt, deletedAt } = event;
  return {
    id,
    tickets,
    totalPricePaise,
    status,
    bookedAt,
    event: { id: event.id, code, name, venue, category, startsAt },
    // About the event, not the booking: true even if the user had already cancelled (A#16).
    eventCancelledByOrganiser: deletedAt !== null && deletedAt < startsAt,
  };
}
