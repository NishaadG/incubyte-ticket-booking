import { ConflictError, NotFoundError } from '../domain/errors.js';
import type { Event } from '../events/event-repository.js';
import type { Clock } from '../events/event-service.js';
import type { Booking, BookingRepository } from './booking-repository.js';

/** A booking as the API shows it: with the event's details (A#11, A#16). */
export interface BookingView extends Omit<Booking, 'userId' | 'eventId'> {
  event: Pick<Event, 'id' | 'code' | 'name' | 'venue' | 'category' | 'startsAt'>;
  /** True when the event was deleted before it started (A#16). */
  eventCancelledByOrganiser: boolean;
}

const eventNotFound = () =>
  new NotFoundError({ code: 'EVENT_NOT_FOUND', title: 'Event not found', detail: 'No such event.' });

const eventStarted = () =>
  new ConflictError({
    code: 'EVENT_STARTED',
    title: 'Event has already started',
    detail: "Tickets can't be booked once the event has started.",
  });

const insufficientSeats = (available: number) =>
  new ConflictError({
    code: 'INSUFFICIENT_SEATS',
    title: 'Not enough seats',
    detail: `Only ${available} seat${available === 1 ? '' : 's'} left.`,
    errors: [{ field: 'tickets', message: `At most ${available}.` }],
  });

/** Booking tickets (brief business rules; ASSUMPTIONS #3, #12, #15, #18). */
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
      if (!event) throw eventNotFound();
      if (event.startsAt <= this.now()) throw eventStarted();
      if (tickets > event.seatsAvailable) throw insufficientSeats(event.seatsAvailable);

      await scope.takeSeats(tickets);
      const booking = await scope.createBooking({ userId, tickets, totalPricePaise: event.pricePaise * tickets });
      return toView(booking, event);
    });
  }
}

function toView({ id, tickets, totalPricePaise, status, bookedAt }: Booking, event: Event): BookingView {
  const { code, name, venue, category, startsAt } = event;
  return {
    id,
    tickets,
    totalPricePaise,
    status,
    bookedAt,
    event: { id: event.id, code, name, venue, category, startsAt },
    eventCancelledByOrganiser: false,
  };
}
