import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { loginAs } from '../../support/auth-helpers.js';
import { insertEvent, seatsOf } from '../../support/event-helpers.js';
import { createTestApp } from '../../support/test-app.js';
import { useTestDatabase } from '../../support/test-database.js';

describe('POST /api/events/:id/book', () => {
  const t = useTestDatabase();
  let app: ReturnType<typeof createTestApp>;
  let user: string;

  beforeEach(async () => {
    app = createTestApp(t.db);
    user = await loginAs(app, t.db, 'user');
  });

  const book = (eventId: string, body: unknown, token = user) =>
    request(app)
      .post(`/api/events/${eventId}/book`)
      .set('Authorization', `Bearer ${token}`)
      .send(body as object);

  it('creates a confirmed booking: 201 with tickets, total, booking time and event details (S4-01)', async () => {
    const { id } = await insertEvent(t.db, { code: 'COLD-1', pricePaise: 250000 });

    const res = await book(id, { tickets: 2 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      status: 'confirmed',
      tickets: 2,
      totalPricePaise: 500000,
      bookedAt: expect.any(String),
      event: expect.objectContaining({ id, code: 'COLD-1' }),
      eventCancelledByOrganiser: false,
    });
    expect(Math.abs(Date.parse(res.body.bookedAt) - Date.now())).toBeLessThan(60_000);
  });

  it('lowers seats available by exactly the tickets booked, down to 0 (S4-02)', async () => {
    const { id } = await insertEvent(t.db, { seatsAvailable: 5 });

    await book(id, { tickets: 2 });
    expect(await seatsOf(t.db, id)).toBe(3);

    expect((await book(id, { tickets: 3 })).status).toBe(201);
    expect(await seatsOf(t.db, id)).toBe(0);
  });

  it.each([
    [{ tickets: 0 }],
    [{ tickets: -1 }],
    [{ tickets: 1.5 }],
    [{ tickets: '2' }],
    [{}],
    [{ tickets: 1, seat: 'A1' }],
  ])('rejects %j with 400, leaving seats unchanged (S4-03)', async (body) => {
    const { id } = await insertEvent(t.db, { seatsAvailable: 5 });

    const res = await book(id, body);

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(await seatsOf(t.db, id)).toBe(5);
  });

  it('rejects more tickets than seats available with 409 INSUFFICIENT_SEATS, leaving seats unchanged (S4-04)', async () => {
    const { id } = await insertEvent(t.db, { seatsAvailable: 5 });

    const res = await book(id, { tickets: 6 });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'INSUFFICIENT_SEATS' });
    expect(await seatsOf(t.db, id)).toBe(5);
  });

  it('rejects an event that has started with 409 EVENT_STARTED, by the server clock (S4-05, A#15)', async () => {
    const { id } = await insertEvent(t.db, { startsAt: new Date(Date.now() - 1000) });

    const res = await book(id, { tickets: 1 });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: 'EVENT_STARTED' });
    expect(await seatsOf(t.db, id)).toBe(5);
  });

  it('returns 404 for unknown and deleted events, and 400 for a malformed id (S4-06, A#30)', async () => {
    const deleted = await insertEvent(t.db, { deletedAt: new Date() });

    expect((await book(deleted.id, { tickets: 1 })).status).toBe(404);
    expect((await book(randomUUID(), { tickets: 1 })).status).toBe(404);
    expect((await book('not-a-uuid', { tickets: 1 })).status).toBe(400);
  });

  it('lets admins book, and keeps two bookings by one user for one event separate (S4-07)', async () => {
    const admin = await loginAs(app, t.db, 'admin');
    const { id } = await insertEvent(t.db, { seatsAvailable: 5 });

    expect((await book(id, { tickets: 1 }, admin)).status).toBe(201);
    const first = await book(id, { tickets: 1 });
    const second = await book(id, { tickets: 1 });

    expect(first.body.id).not.toBe(second.body.id);
    expect(await t.db.selectFrom('bookings').selectAll().execute()).toHaveLength(3);
  });

  it("keeps the total at the booking-time price when the event's price changes later (S4-08)", async () => {
    const { id } = await insertEvent(t.db, { pricePaise: 100000 });
    const booked = await book(id, { tickets: 2 });

    await t.db.updateTable('events').set({ pricePaise: 999999 }).where('id', '=', id).execute();

    const row = await t.db
      .selectFrom('bookings')
      .select('totalPricePaise')
      .where('id', '=', booked.body.id as string)
      .executeTakeFirstOrThrow();
    expect(row.totalPricePaise).toBe(200000);
  });

  it('refuses, at the database, any write that would make seats available negative (S4-09)', async () => {
    const { id } = await insertEvent(t.db, { seatsAvailable: 1 });

    await expect(
      t.db.updateTable('events').set({ seatsAvailable: -1 }).where('id', '=', id).execute(),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('requires a login (A#14)', async () => {
    const { id } = await insertEvent(t.db);

    expect((await request(app).post(`/api/events/${id}/book`).send({ tickets: 1 })).status).toBe(401);
  });
});
