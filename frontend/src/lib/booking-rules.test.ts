import { describe, expect, it } from 'vitest';
import { bookingAvailability, canCancel, isValidTicketCount } from './booking-rules';

const NOW = new Date('2027-01-15T10:00:00Z');
const later = '2027-01-16T10:00:00.000Z';
const earlier = '2027-01-14T10:00:00.000Z';

// These mirror the server's rules for display only; the server still decides (A#15).
describe('bookingAvailability (S6-11)', () => {
  it('is available for an upcoming event with seats', () => {
    expect(bookingAvailability({ startsAt: later, seatsAvailable: 3 }, NOW)).toBe('available');
  });

  it('is sold out with no seats', () => {
    expect(bookingAvailability({ startsAt: later, seatsAvailable: 0 }, NOW)).toBe('sold-out');
  });

  it('is started from the exact start time, before checking seats', () => {
    expect(bookingAvailability({ startsAt: NOW.toISOString(), seatsAvailable: 3 }, NOW)).toBe('started');
    expect(bookingAvailability({ startsAt: earlier, seatsAvailable: 0 }, NOW)).toBe('started');
  });
});

describe('isValidTicketCount (S6-12)', () => {
  it.each([1, 3, 5])('accepts %i of 5 seats', (n) => {
    expect(isValidTicketCount(n, 5)).toBe(true);
  });

  it.each([0, -1, 6, 1.5, Number.NaN])('rejects %d of 5 seats', (n) => {
    expect(isValidTicketCount(n, 5)).toBe(false);
  });
});

describe('canCancel (S6-15)', () => {
  it('allows a confirmed booking for an event that has not started', () => {
    expect(canCancel({ status: 'confirmed', event: { startsAt: later } }, NOW)).toBe(true);
  });

  it('refuses a cancelled booking, or an event that has started', () => {
    expect(canCancel({ status: 'cancelled', event: { startsAt: later } }, NOW)).toBe(false);
    expect(canCancel({ status: 'confirmed', event: { startsAt: earlier } }, NOW)).toBe(false);
    expect(canCancel({ status: 'confirmed', event: { startsAt: NOW.toISOString() } }, NOW)).toBe(false);
  });
});
