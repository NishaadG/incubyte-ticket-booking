import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../support/test-database.js';

// Direct writes, bypassing the service, prove the database itself enforces these rules
// (spec S3 tests, S4-09; ASSUMPTIONS #4, #5, #7, #16, #18, #30).
describe('events table', () => {
  const t = useTestDatabase();

  const event = (overrides: Record<string, unknown> = {}) => ({
    code: 'COLDPLAY-27',
    name: 'Coldplay Live',
    venue: 'DY Patil Stadium',
    category: 'concert' as const,
    startsAt: new Date('2030-01-15T14:00:00Z'),
    pricePaise: 250000,
    seatsAvailable: 100,
    ...overrides,
  });

  const insert = (overrides: Record<string, unknown> = {}) =>
    t.db
      .insertInto('events')
      .values(event(overrides) as never)
      .returningAll()
      .executeTakeFirstOrThrow();

  it('gives a new event a UUID id, no deleted_at and a creation time', async () => {
    const row = await insert();

    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.deletedAt).toBeNull();
    expect(row.createdAt).toBeInstanceOf(Date);
  });

  it('refuses a duplicate event code, even when the first event is deleted (A#16)', async () => {
    await insert({ deletedAt: new Date() });

    await expect(insert()).rejects.toMatchObject({ code: '23505' });
  });

  it.each([
    ['seats available below 0 (A#18 safety net)', { seatsAvailable: -1 }],
    ['seats available above 150,000 (A#7)', { seatsAvailable: 150001 }],
    ['a negative price', { pricePaise: -1 }],
    ['a price above 100,000,000 paise (A#30)', { pricePaise: 100000001 }],
    ['an unknown category (A#5)', { category: 'opera' }],
  ])('refuses %s', async (_label, overrides) => {
    await expect(insert(overrides)).rejects.toMatchObject({ code: '23514' });
  });

  it('allows exactly 0 seats and exactly 150,000 seats', async () => {
    await expect(insert({ seatsAvailable: 0 })).resolves.toBeDefined();
    await expect(insert({ code: 'BIG-1', seatsAvailable: 150000 })).resolves.toBeDefined();
  });
});
