import type { BookingStatus } from '../db/schema.js';
import type { Event } from '../events/event-repository.js';

export interface Booking {
  id: string;
  userId: string;
  eventId: string;
  tickets: number;
  totalPricePaise: number;
  status: BookingStatus;
  bookedAt: Date;
}

export type NewBooking = Pick<Booking, 'userId' | 'tickets' | 'totalPricePaise'>;

/**
 * Everything one operation may do to one event's seats and bookings. The real repository
 * gives every operation on the same event its turn here (ASSUMPTIONS #18).
 */
export interface EventScope {
  /** The event as read inside this scope, or undefined if it doesn't exist or is deleted. */
  readonly event: Event | undefined;
  /** Removes seats from seats available. */
  takeSeats(tickets: number): Promise<void>;
  createBooking(booking: NewBooking): Promise<Booking>;
}

export interface BookingRepository {
  /** Runs `work` against one event. All seat changes for an event go through here. */
  withEvent<T>(eventId: string, work: (scope: EventScope) => Promise<T>): Promise<T>;
}
