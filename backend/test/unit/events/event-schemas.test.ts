import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../../src/domain/errors.js';
import {
  createEventSchema,
  eventIdSchema,
  listQuerySchema,
  parseUpdateEvent,
  searchQuerySchema,
} from '../../../src/events/event-schemas.js';
import { parseRequest } from '../../../src/http/validation.js';

const valid = {
  code: 'coldplay-27',
  name: 'Coldplay Live',
  venue: 'DY Patil Stadium',
  category: 'concert',
  startsAt: '2030-01-15T19:30:00+05:30',
  pricePaise: 250000,
  seatsAvailable: 100,
};

const fieldsOf = (fn: () => unknown): string[] => {
  try {
    fn();
  } catch (error) {
    if (error instanceof ValidationError) return (error.errors ?? []).map((e) => e.field);
    throw error;
  }
  return [];
};

describe('createEventSchema', () => {
  const parse = (body: unknown) => parseRequest(createEventSchema, body);

  it('stores the code trimmed and in uppercase, and the start time as a moment in UTC (A#4, A#8)', () => {
    const event = parse({ ...valid, code: '  coldplay-27 ' });

    expect(event.code).toBe('COLDPLAY-27');
    expect(event.startsAt.toISOString()).toBe('2030-01-15T14:00:00.000Z');
  });

  it.each(['AB', 'A'.repeat(21), 'COLD PLAY', 'COLD_PLAY', 'ÉVÉNEMENT'])('rejects the code %j (A#4)', (code) => {
    expect(fieldsOf(() => parse({ ...valid, code }))).toEqual(['code']);
  });

  it('rejects a category outside the fixed list (A#5)', () => {
    expect(fieldsOf(() => parse({ ...valid, category: 'opera' }))).toEqual(['category']);
  });

  it.each(['2030-01-15T19:30:00', '2030-01-15', 'next friday'])(
    'rejects the start time %j, which has no offset or is not a timestamp (A#8)',
    (startsAt) => {
      expect(fieldsOf(() => parse({ ...valid, startsAt }))).toEqual(['startsAt']);
    },
  );

  it('accepts a price of 0 and of 100,000,000 paise, and rejects -1, 100,000,001 and 2.5 (A#9, A#30)', () => {
    expect(fieldsOf(() => parse({ ...valid, pricePaise: 0 }))).toEqual([]);
    expect(fieldsOf(() => parse({ ...valid, pricePaise: 100000000 }))).toEqual([]);
    for (const pricePaise of [-1, 100000001, 2.5]) {
      expect(fieldsOf(() => parse({ ...valid, pricePaise }))).toEqual(['pricePaise']);
    }
  });

  it('accepts 1 and 150,000 starting seats, and rejects 0, 150,001 and 2.5 (S3-07)', () => {
    expect(fieldsOf(() => parse({ ...valid, seatsAvailable: 1 }))).toEqual([]);
    expect(fieldsOf(() => parse({ ...valid, seatsAvailable: 150000 }))).toEqual([]);
    for (const seatsAvailable of [0, 150001, 2.5]) {
      expect(fieldsOf(() => parse({ ...valid, seatsAvailable }))).toEqual(['seatsAvailable']);
    }
  });

  it('trims name and venue and requires 1 to 200 characters (A#30)', () => {
    expect(parse({ ...valid, name: '  Coldplay  ' }).name).toBe('Coldplay');
    expect(fieldsOf(() => parse({ ...valid, name: '   ', venue: 'v'.repeat(201) })).sort()).toEqual(['name', 'venue']);
  });

  it('rejects fields it does not define (A#27)', () => {
    expect(fieldsOf(() => parse({ ...valid, featured: true }))).toEqual(['featured']);
  });
});

describe('parseUpdateEvent', () => {
  it('accepts any subset of editable fields (A#31)', () => {
    expect(parseUpdateEvent({ venue: 'Wankhede' })).toEqual({ venue: 'Wankhede' });
  });

  it.each(['seatsAvailable', 'seats'])(
    'rejects the seat field %s with SEATS_NOT_EDITABLE naming it (A#17)',
    (field) => {
      let caught: unknown;
      try {
        parseUpdateEvent({ name: 'x', [field]: 10 });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ValidationError);
      expect(caught).toMatchObject({ code: 'SEATS_NOT_EDITABLE', errors: [{ field }] });
      expect((caught as ValidationError).detail).toMatch(/add-seats/);
    },
  );

  it('requires at least one editable field', () => {
    expect(() => parseUpdateEvent({})).toThrow(ValidationError);
  });
});

describe('search and list queries', () => {
  it('accepts every filter and turns prices into numbers (A#10)', () => {
    const query = parseRequest(searchQuerySchema, {
      name: 'cold',
      venue: 'stadium',
      category: 'concert',
      from: '2030-01-01T00:00:00.000+05:30',
      to: '2030-01-20T23:59:59.999+05:30',
      minPrice: '0',
      maxPrice: '500000',
    });

    expect(query).toMatchObject({ name: 'cold', category: 'concert', minPricePaise: 0, maxPricePaise: 500000 });
    expect(query.to?.toISOString()).toBe('2030-01-20T18:29:59.999Z');
  });

  it.each([
    [{ from: '2030-01-20T00:00:00Z', to: '2030-01-01T00:00:00Z' }, 'to'],
    [{ minPrice: '500', maxPrice: '100' }, 'maxPrice'],
    [{ minPrice: '-1' }, 'minPrice'],
    [{ minPrice: '1.5' }, 'minPrice'],
    [{ from: '2030-01-01T00:00:00' }, 'from'],
    [{ category: 'opera' }, 'category'],
    [{ colour: 'red' }, 'colour'],
  ])('rejects %j on the %s field (A#10, A#27)', (query, field) => {
    expect(fieldsOf(() => parseRequest(searchQuerySchema, query))).toContain(field);
  });

  it('accepts includePast only as true or false (A#27)', () => {
    expect(parseRequest(listQuerySchema, { includePast: 'true' })).toEqual({ includePast: true });
    expect(parseRequest(listQuerySchema, {})).toEqual({ includePast: false });
    expect(fieldsOf(() => parseRequest(listQuerySchema, { includePast: 'yes' }))).toEqual(['includePast']);
  });

  it('requires an event id to be a UUID (A#30)', () => {
    expect(fieldsOf(() => parseRequest(eventIdSchema, { id: 'not-a-uuid' }))).toEqual(['id']);
  });
});
