/**
 * The server's booking rules, mirrored for display only: they decide what to disable and show.
 * The server checks everything again with its own clock and has the final say (A#15).
 */

export type BookingAvailability = 'available' | 'sold-out' | 'started';

/** "Started" from the exact start time, and it wins over "sold out" (A#18 order). */
export function bookingAvailability(
  event: { startsAt: string; seatsAvailable: number },
  now: Date,
): BookingAvailability {
  if (Date.parse(event.startsAt) <= now.getTime()) return 'started';
  if (event.seatsAvailable <= 0) return 'sold-out';
  return 'available';
}

/** A whole number from 1 to the seats available (brief; S6-12). */
export function isValidTicketCount(tickets: number, seatsAvailable: number): boolean {
  return Number.isInteger(tickets) && tickets >= 1 && tickets <= seatsAvailable;
}

/** Cancel shows only on a confirmed booking whose event hasn't started (A#11, S6-15). */
export function canCancel(booking: { status: string; event: { startsAt: string } }, now: Date): boolean {
  return booking.status === 'confirmed' && Date.parse(booking.event.startsAt) > now.getTime();
}
