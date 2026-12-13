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

/** An event as locked inside a scope, deleted or not, so callers can tell deleted from missing. */
export type LockedEvent = Event & { deletedAt: Date | null };

/**
 * Everything one operation may do to one event's seats and bookings. The real repository
 * runs it in a transaction holding the event's row lock, so operations on the same event
 * take turns (ASSUMPTIONS #18). Locks are taken event first, then bookings.
 */
export interface EventScope {
  /** The locked event (deleted or not), or undefined if there is no such event. */
  readonly event: LockedEvent | undefined;
  takeSeats(tickets: number): Promise<void>;
  addSeats(seats: number): Promise<void>;
  createBooking(booking: NewBooking): Promise<Booking>;
  /** Locks and re-reads one of this event's bookings: its status may have changed meanwhile. */
  lockBooking(bookingId: string): Promise<Booking | undefined>;
  cancelBooking(bookingId: string, at: Date): Promise<Booking>;
  /** Cancels every confirmed booking of the event; returns how many tickets that released. */
  cancelConfirmedBookings(at: Date): Promise<number>;
  markDeleted(at: Date): Promise<void>;
}

export interface BookingWithEvent {
  booking: Booking;
  event: LockedEvent;
}

export interface BookingRepository {
  /** Runs `work` against one event. All seat changes for an event go through here. */
  withEvent<T>(eventId: string, work: (scope: EventScope) => Promise<T>): Promise<T>;
  /** A booking by id that belongs to this user, read without a lock (A#20). */
  findForUser(bookingId: string, userId: string): Promise<Booking | undefined>;
  /** All of the user's bookings with their events (deleted ones too), newest first. */
  listForUser(userId: string): Promise<BookingWithEvent[]>;
}
