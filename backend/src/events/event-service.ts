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

  async delete(id: string): Promise<void> {
    if (!(await this.events.softDelete(id, this.now()))) throw notFound();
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
