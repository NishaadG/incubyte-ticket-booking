import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../support/test-database.js';

// Direct writes prove the database itself enforces the booking record's rules (A#12, brief).
describe('bookings table', () => {
  const t = useTestDatabase();

  async function userAndEvent() {
    const user = await t.db
      .insertInto('users')
      .values({ name: 'Asha', email: 'asha@example.com', passwordHash: 'h' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const event = await t.db
      .insertInto('events')
      .values({
        code: 'E-1',
        name: 'E',
        venue: 'V',
        category: 'concert',
        startsAt: new Date('2030-01-01T00:00:00Z'),
        pricePaise: 100_000_000,
        seatsAvailable: 150_000,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    return { userId: user.id, eventId: event.id };
  }

  const booking = (ids: { userId: string; eventId: string }, overrides: Record<string, unknown> = {}) => ({
    ...ids,
    tickets: 2,
    totalPricePaise: 500000,
    ...overrides,
  });

  it('stores a booking as confirmed, with a UUID id and the booking time, by default', async () => {
    const ids = await userAndEvent();

    const row = await t.db.insertInto('bookings').values(booking(ids)).returningAll().executeTakeFirstOrThrow();

    expect(row).toMatchObject({ status: 'confirmed', tickets: 2, totalPricePaise: 500000, cancelledAt: null });
    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.bookedAt).toBeInstanceOf(Date);
  });

  it('holds totals beyond the 32-bit range exactly, as a number (₹10 lakh × 150,000 tickets)', async () => {
    const ids = await userAndEvent();
    const total = 100_000_000 * 150_000;

    const row = await t.db
      .insertInto('bookings')
      .values(booking(ids, { tickets: 150_000, totalPricePaise: total }))
      .returning('totalPricePaise')
      .executeTakeFirstOrThrow();

    expect(row.totalPricePaise).toBe(total);
  });

  it.each([
    ['0 tickets', { tickets: 0 }],
    ['a negative total', { totalPricePaise: -1 }],
    ['an unknown status', { status: 'pending' }],
  ])('refuses %s', async (_label, overrides) => {
    const ids = await userAndEvent();

    await expect(t.db.insertInto('bookings').values(booking(ids, overrides)).execute()).rejects.toMatchObject({
      code: '23514',
    });
  });

  it('refuses a booking for a user or event that does not exist', async () => {
    const ids = await userAndEvent();
    const missing = '00000000-0000-4000-8000-000000000000';

    await expect(
      t.db
        .insertInto('bookings')
        .values(booking({ ...ids, eventId: missing }))
        .execute(),
    ).rejects.toMatchObject({ code: '23503' }); // foreign_key_violation
    await expect(
      t.db
        .insertInto('bookings')
        .values(booking({ ...ids, userId: missing }))
        .execute(),
    ).rejects.toMatchObject({ code: '23503' });
  });
});
