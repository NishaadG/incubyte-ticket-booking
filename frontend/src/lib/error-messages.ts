import { ApiError } from '../api/client';

/** Friendly text chosen by the error's `code`, never by parsing its wording (A#19). */
const MESSAGES: Record<string, string> = {
  INSUFFICIENT_SEATS: 'Not enough seats left for that many tickets. Try fewer.',
  EVENT_STARTED: 'This event has already started.',
  EVENT_NOT_FOUND: 'This event no longer exists.',
  BOOKING_NOT_FOUND: 'This booking no longer exists.',
  BOOKING_ALREADY_CANCELLED: 'This booking is already cancelled.',
  EVENT_CODE_TAKEN: 'That event code is already in use.',
  SEAT_CAP_EXCEEDED: 'That would take the event past 150,000 seats.',
  EVENT_IN_PAST: 'The start time must be in the future.',
  SEATS_NOT_EDITABLE: 'Seats are changed with "Add seats", not by editing.',
  INVALID_CREDENTIALS: 'Wrong email or password.',
  EMAIL_TAKEN: 'An account with this email already exists.',
  NETWORK_ERROR: "Couldn't reach the server. Check your connection and try again.",
  FORBIDDEN: "You don't have permission to do that.",
};

export function messageFor(error: unknown): string {
  if (error instanceof ApiError) return MESSAGES[error.code] ?? error.detail ?? error.title;
  return 'Something went wrong. Please try again.';
}
