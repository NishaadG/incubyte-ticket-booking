import type { BookingRepository } from '../bookings/booking-repository.js';
import { eventStarted } from '../bookings/booking-service.js';
import { ConflictError, NotFoundError, ValidationError } from '../domain/errors.js';
import {
  EventCodeTakenError,
  type Event,
  type EventPatch,
  type EventRepository,
  type NewEvent,
  type SearchFilters,
} from './event-repository.js';

/** The server clock. Every time-based rule uses it, never the client's (ASSUMPTIONS #15). */
export type Clock = () => Date;

const notFound = () =>
  new NotFoundError({ code: 'EVENT_NOT_FOUND', title: 'Event not found', detail: 'No such event.' });

const inThePast = () =>
  new ValidationError({
    code: 'EVENT_IN_PAST',
    title: 'Event start time is in the past',
    detail: 'An event must start in the future.',
    errors: [{ field: 'startsAt', message: 'Must be in the future.' }],
  });

const alreadyStarted = () =>
  new ConflictError({
    code: 'EVENT_STARTED',
    title: 'Event has already started',
    detail: "An event that has started can't have its start time changed.",
    errors: [{ field: 'startsAt', message: "Can't be changed once the event has started." }],
  });

const MAX_TOTAL_SEATS = 150_000;

const seatCapExceeded = (current: number) =>
  new ConflictError({
    code: 'SEAT_CAP_EXCEEDED',
    title: 'Seat limit exceeded',
    detail: `An event can have at most ${MAX_TOTAL_SEATS} seats available; it has ${current}.`,
    errors: [{ field: 'seats', message: `At most ${MAX_TOTAL_SEATS - current}.` }],
  });

const codeTaken = (code: string | undefined) =>
  new ConflictError({
    code: 'EVENT_CODE_TAKEN',
    title: 'Event code already in use',
    detail: code === undefined ? 'That event code is already in use.' : `Event code ${code} is already in use.`,
    errors: [{ field: 'code', message: 'Already in use.' }],
  });

/** Creating, editing, deleting and finding events (ASSUMPTIONS #4–#6, #10, #15, #16, #31, #32). */
export class EventService {
  constructor(
    private readonly events: EventRepository,
    /** Per-event locked scope for anything that changes seats or bookings (A#18). */
    private readonly scopes: BookingRepository,
    private readonly now: Clock,
  ) {}

  async create(event: NewEvent): Promise<Event> {
    if (event.startsAt <= this.now()) throw inThePast();
    return this.withCodeCheck(event.code, () => this.events.create(event));
  }

  async update(id: string, patch: EventPatch): Promise<Event> {
    const current = await this.events.findActive(id);
    if (!current) throw notFound();

    // Resending the current start time isn't a change, so a started event can still be edited (#31).
    const newStart = patch.startsAt;
    if (newStart !== undefined && newStart.getTime() !== current.startsAt.getTime()) {
      const now = this.now();
      // Moving a started event at all could reopen booking on an event that already began (#31).
      if (current.startsAt <= now) throw alreadyStarted();
      if (newStart <= now) throw inThePast();
    }

    const updated = await this.withCodeCheck(patch.code, () => this.events.update(id, patch));
    if (!updated) throw notFound();
    return updated;
  }

  /**
   * Soft delete (A#16), all in one locked transaction so a booking can't slip in between:
   * an upcoming event's confirmed bookings are cancelled and their seats returned; a started
   * event's bookings are left exactly as they were.
   */
  delete(id: string): Promise<void> {
    return this.scopes.withEvent(id, async (scope) => {
      const { event } = scope;
      if (!event || event.deletedAt !== null) throw notFound();
      const now = this.now();
      if (event.startsAt > now) {
        await scope.addSeats(await scope.cancelConfirmedBookings(now));
      }
      await scope.markDeleted(now);
    });
  }

  /** Adds 1–10,000 seats (checked at the HTTP edge), never past 150,000 in total (A#7). */
  addSeats(id: string, seats: number): Promise<Event> {
    return this.scopes.withEvent(id, async (scope) => {
      const { event } = scope;
      if (!event || event.deletedAt !== null) throw notFound();
      if (event.startsAt <= this.now()) throw eventStarted("Seats can't be added once the event has started.");
      if (event.seatsAvailable + seats > MAX_TOTAL_SEATS) throw seatCapExceeded(event.seatsAvailable);

      await scope.addSeats(seats);
      const { deletedAt: _deletedAt, ...rest } = event;
      return { ...rest, seatsAvailable: event.seatsAvailable + seats };
    });
  }

  async get(id: string): Promise<Event> {
    const event = await this.events.findActive(id);
    if (!event) throw notFound();
    return event;
  }

  list({ includePast }: { includePast: boolean }): Promise<Event[]> {
    return this.events.list({ now: this.now(), includePast });
  }

  search(filters: SearchFilters, { includePast }: { includePast: boolean }): Promise<Event[]> {
    return this.events.list({ now: this.now(), includePast, ...filters });
  }

  private async withCodeCheck<T>(code: string | undefined, write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof EventCodeTakenError) throw codeTaken(code);
      throw error;
    }
  }
}
