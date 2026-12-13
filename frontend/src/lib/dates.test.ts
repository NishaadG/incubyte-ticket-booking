import { afterEach, describe, expect, it, vi } from 'vitest';
import { dateRangeToQuery, formatEventDate, fromDateTimeInput, toDateTimeInput, toIsoWithOffset } from './dates';

/** Node reads TZ on each date operation, so changing it switches the "browser's" time zone. */
const inTimeZone = (tz: string) => {
  vi.stubEnv('TZ', tz);
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('dateRangeToQuery (A#10, S6-09)', () => {
  it('turns picked dates into the start and last millisecond of those days in the browser time zone, with its offset', () => {
    inTimeZone('Asia/Kolkata');

    expect(dateRangeToQuery({ from: '2027-01-01', to: '2027-01-20' })).toEqual({
      from: '2027-01-01T00:00:00.000+05:30',
      to: '2027-01-20T23:59:59.999+05:30',
    });
  });

  it('uses whatever zone the browser is in, including negative offsets', () => {
    inTimeZone('America/New_York');

    expect(dateRangeToQuery({ from: '2027-01-20', to: '2027-01-20' })).toEqual({
      from: '2027-01-20T00:00:00.000-05:00',
      to: '2027-01-20T23:59:59.999-05:00',
    });
  });

  it('includes an 11 PM event on the end date and excludes 12:30 AM the next day (the A#10 worked example)', () => {
    inTimeZone('Asia/Kolkata');
    const { to } = dateRangeToQuery({ to: '2027-01-20' });
    const upper = Date.parse(to ?? '');

    expect(Date.parse('2027-01-20T23:00:00+05:30')).toBeLessThanOrEqual(upper);
    expect(Date.parse('2027-01-21T00:30:00+05:30')).toBeGreaterThan(upper);
  });

  it('leaves out a date that was not picked', () => {
    expect(dateRangeToQuery({ from: '2027-01-01' })).toEqual({
      from: expect.stringMatching(/^2027-01-01T00:00:00\.000/),
    });
    expect(dateRangeToQuery({})).toEqual({});
  });
});

describe('toIsoWithOffset', () => {
  it('writes a moment as local time with the zone offset', () => {
    inTimeZone('Asia/Kolkata');

    expect(toIsoWithOffset(new Date('2027-03-01T14:00:00Z'))).toBe('2027-03-01T19:30:00.000+05:30');
  });
});

describe('datetime-local conversion (admin form)', () => {
  it('round-trips an event start through the input in the browser zone', () => {
    inTimeZone('Asia/Kolkata');

    expect(toDateTimeInput('2027-01-15T14:00:00.000Z')).toBe('2027-01-15T19:30');
    expect(fromDateTimeInput('2027-01-15T19:30')).toBe('2027-01-15T19:30:00.000+05:30');
  });
});

describe('formatEventDate (A#8)', () => {
  it("shows an event's start in the browser's time zone", () => {
    inTimeZone('Asia/Kolkata');

    expect(formatEventDate('2027-01-15T14:00:00.000Z')).toBe('Fri, 15 Jan 2027, 7:30 pm');
  });
});
