import { describe, expect, it } from 'vitest';
import { addSeatsSchema, bookingIdSchema } from '../../../src/bookings/booking-schemas.js';
import { ValidationError } from '../../../src/domain/errors.js';
import { parseRequest } from '../../../src/http/validation.js';

describe('addSeatsSchema (A#7)', () => {
  it('accepts 1 and 10,000 seats', () => {
    expect(parseRequest(addSeatsSchema, { seats: 1 })).toEqual({ seats: 1 });
    expect(parseRequest(addSeatsSchema, { seats: 10000 })).toEqual({ seats: 10000 });
  });

  it.each([0, 10001, 2.5, '50', undefined])('rejects %j (S4-11)', (seats) => {
    expect(() => parseRequest(addSeatsSchema, { seats })).toThrow(ValidationError);
  });
});

describe('bookingIdSchema (A#20)', () => {
  it('requires a UUID', () => {
    expect(() => parseRequest(bookingIdSchema, { id: 'not-a-uuid' })).toThrow(ValidationError);
  });
});
