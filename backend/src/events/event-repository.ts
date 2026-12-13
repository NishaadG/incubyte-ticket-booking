import type { Category } from '../db/schema.js';

export interface Event {
  id: string;
  code: string;
  name: string;
  venue: string;
  category: Category;
  startsAt: Date;
  pricePaise: number;
  seatsAvailable: number;
}

export type NewEvent = Omit<Event, 'id'>;

/** Fields an admin can change with PUT. Seats are not among them (ASSUMPTIONS #17). */
export type EventPatch = Partial<Omit<Event, 'id' | 'seatsAvailable'>>;

/** Search filters (ASSUMPTIONS #10). All optional; an event must match every one given. */
export interface SearchFilters {
  name?: string;
  venue?: string;
  category?: Category;
  from?: Date;
  to?: Date;
  minPricePaise?: number;
  maxPricePaise?: number;
}

export interface EventQuery extends SearchFilters {
  /** The server's current time: "upcoming" means starting after this (ASSUMPTIONS #15). */
  now: Date;
  /** Include started and past events too (admins only; checked before this is set). */
  includePast: boolean;
}

/** Thrown by create and update when the code is already used by any event, deleted or not. */
export class EventCodeTakenError extends Error {
  constructor() {
    super('Event code already in use');
    this.name = 'EventCodeTakenError';
  }
}

export interface EventRepository {
  create(event: NewEvent): Promise<Event>;
  /** The event if it exists and isn't deleted. */
  findActive(id: string): Promise<Event | undefined>;
  /** Applies the patch to a non-deleted event; undefined if there is none. */
  update(id: string, patch: EventPatch): Promise<Event | undefined>;
  /** Marks a non-deleted event deleted at `at`; false if there was none. */
  softDelete(id: string, at: Date): Promise<boolean>;
  /** Non-deleted events matching the query, earliest first, then by name. */
  list(query: EventQuery): Promise<Event[]>;
}
