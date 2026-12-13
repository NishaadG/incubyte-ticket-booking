import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { loginAs } from '../../support/auth-helpers.js';
import { insertEvent, seatsOf } from '../../support/event-helpers.js';
import { createTestApp } from '../../support/test-app.js';
import { useTestDatabase } from '../../support/test-database.js';

const DAY = 24 * 60 * 60 * 1000;

describe('add seats, cancel, My Bookings and deleting events with bookings (Slice 4)', () => {
  const t = useTestDatabase();
  let app: ReturnType<typeof createTestApp>;
  let admin: string;
  let user: string;

  beforeEach(async () => {
    app = createTestApp(t.db);
    admin = await loginAs(app, t.db, 'admin');
    user = await loginAs(app, t.db, 'user');
  });

  const as = (token: string) => ({
    get: (path: string) => request(app).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body: object = {}) =>
      request(app).post(path).set('Authorization', `Bearer ${token}`).send(body),
    delete: (path: string) => request(app).delete(path).set('Authorization', `Bearer ${token}`),
  });

  const book = async (eventId: string, tickets: number, token = user) => {
    const res = await as(token).post(`/api/events/${eventId}/book`, { tickets });
    expect(res.status).toBe(201);
    return res.body as { id: string };
  };
  const statusOf = async (bookingId: string) =>
    (await t.db.selectFrom('bookings').select('status').where('id', '=', bookingId).executeTakeFirstOrThrow()).status;
  /** Moves an event's start time into the past directly, as if time had passed. */
  const startEvent = (eventId: string) =>
    t.db
      .updateTable('events')
      .set({ startsAt: new Date(Date.now() - 1000) })
      .where('id', '=', eventId)
      .execute();

  describe('POST /api/events/:id/add-seats', () => {
    it('raises seats available by exactly the amount, returning the event (S4-10)', async () => {
      const { id } = await insertEvent(t.db, { seatsAvailable: 5 });

      const res = await as(admin).post(`/api/events/${id}/add-seats`, { seats: 50 });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id, seatsAvailable: 55 });
      expect(await seatsOf(t.db, id)).toBe(55);
    });

    it.each([0, 10001, 2.5])('rejects %j seats with 400, changing nothing (S4-11)', async (seats) => {
      const { id } = await insertEvent(t.db, { seatsAvailable: 5 });

      expect((await as(admin).post(`/api/events/${id}/add-seats`, { seats })).status).toBe(400);
      expect(await seatsOf(t.db, id)).toBe(5);
    });

    it('accepts reaching exactly 150,000 and refuses going past it with 409 SEAT_CAP_EXCEEDED (S4-12)', async () => {
      const { id } = await insertEvent(t.db, { seatsAvailable: 140000 });

      expect((await as(admin).post(`/api/events/${id}/add-seats`, { seats: 10000 })).status).toBe(200);
      const over = await as(admin).post(`/api/events/${id}/add-seats`, { seats: 1 });

      expect(over.status).toBe(409);
      expect(over.body).toMatchObject({ code: 'SEAT_CAP_EXCEEDED' });
      expect(await seatsOf(t.db, id)).toBe(150000);
    });

    it('refuses a started event with 409, 404s unknown and deleted events, 403s non-admins (S4-13)', async () => {
      const started = await insertEvent(t.db, { startsAt: new Date(Date.now() - DAY) });
      const deleted = await insertEvent(t.db, { deletedAt: new Date() });
      const upcoming = await insertEvent(t.db);

      const startedRes = await as(admin).post(`/api/events/${started.id}/add-seats`, { seats: 1 });
      expect(startedRes.status).toBe(409);
      expect(startedRes.body).toMatchObject({ code: 'EVENT_STARTED' });
      expect((await as(admin).post(`/api/events/${deleted.id}/add-seats`, { seats: 1 })).status).toBe(404);
      expect((await as(admin).post(`/api/events/${randomUUID()}/add-seats`, { seats: 1 })).status).toBe(404);
      expect((await as(user).post(`/api/events/${upcoming.id}/add-seats`, { seats: 1 })).status).toBe(403);
    });
  });

  describe('POST /api/bookings/:id/cancel', () => {
    it('lets the owner cancel: status cancelled and every ticket back in seats available (S4-14)', async () => {
      const { id: eventId } = await insertEvent(t.db, { seatsAvailable: 5 });
      const booking = await book(eventId, 3);

      const res = await as(user).post(`/api/bookings/${booking.id}/cancel`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id: booking.id, status: 'cancelled', tickets: 3 });
      expect(await seatsOf(t.db, eventId)).toBe(5);
    });

    it('leaves other bookings for the same event alone (S4-15)', async () => {
      const { id: eventId } = await insertEvent(t.db, { seatsAvailable: 5 });
      const mine = await book(eventId, 1);
      const other = await book(eventId, 2);

      await as(user).post(`/api/bookings/${mine.id}/cancel`);

      expect(await statusOf(other.id)).toBe('confirmed');
      expect(await seatsOf(t.db, eventId)).toBe(3);
    });

    it('gives the owner 409 for an already cancelled booking and for an event that has started (S4-16)', async () => {
      const { id: eventId } = await insertEvent(t.db, { seatsAvailable: 5 });
      const twice = await book(eventId, 1);
      const late = await book(eventId, 1);
      await as(user).post(`/api/bookings/${twice.id}/cancel`);
      await startEvent(eventId);

      const again = await as(user).post(`/api/bookings/${twice.id}/cancel`);
      const afterStart = await as(user).post(`/api/bookings/${late.id}/cancel`);

      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ code: 'BOOKING_ALREADY_CANCELLED' });
      expect(afterStart.status).toBe(409);
      expect(afterStart.body).toMatchObject({ code: 'EVENT_STARTED' });
    });

    it("answers someone else's booking exactly like an unknown id: 404, even when cancelled or started, and for admins (S4-17)", async () => {
      const stranger = await loginAs(app, t.db, 'user');
      const { id: eventId } = await insertEvent(t.db, { seatsAvailable: 5 });
      const theirs = await book(eventId, 1);
      const unknown = await as(stranger).post(`/api/bookings/${randomUUID()}/cancel`);
      expect(unknown.status).toBe(404);

      const results = [await as(stranger).post(`/api/bookings/${theirs.id}/cancel`)];
      results.push(await as(admin).post(`/api/bookings/${theirs.id}/cancel`));
      await as(user).post(`/api/bookings/${theirs.id}/cancel`); // now cancelled by its owner
      results.push(await as(stranger).post(`/api/bookings/${theirs.id}/cancel`));
      const second = await book(eventId, 1);
      await startEvent(eventId);
      results.push(await as(stranger).post(`/api/bookings/${second.id}/cancel`));

      for (const res of results) {
        expect(res.status).toBe(404);
        expect(res.body).toEqual(unknown.body);
      }
      expect(await statusOf(second.id)).toBe('confirmed');
    });

    it('returns 400 for a malformed booking id (S4-18)', async () => {
      expect((await as(user).post('/api/bookings/not-a-uuid/cancel')).status).toBe(400);
    });

    it('changes neither seats nor status in any rejected case (S4-19)', async () => {
      const stranger = await loginAs(app, t.db, 'user');
      const { id: eventId } = await insertEvent(t.db, { seatsAvailable: 5 });
      const booking = await book(eventId, 2);

      await as(stranger).post(`/api/bookings/${booking.id}/cancel`);
      await startEvent(eventId);
      await as(user).post(`/api/bookings/${booking.id}/cancel`);

      expect(await statusOf(booking.id)).toBe('confirmed');
      expect(await seatsOf(t.db, eventId)).toBe(3);
    });
  });

  describe('GET /api/bookings/me', () => {
    it("lists all of the caller's bookings, cancelled ones too, newest first, and nobody else's (S4-20, S4-21)", async () => {
      const other = await loginAs(app, t.db, 'user');
      const { id: eventId } = await insertEvent(t.db, { code: 'MINE-1', seatsAvailable: 10 });
      const first = await book(eventId, 1);
      const second = await book(eventId, 2);
      await book(eventId, 1, other);
      await as(user).post(`/api/bookings/${first.id}/cancel`);

      const res = await as(user).get('/api/bookings/me');

      expect(res.status).toBe(200);
      expect(res.body.map((b: { id: string; status: string }) => [b.id, b.status])).toEqual([
        [second.id, 'confirmed'],
        [first.id, 'cancelled'],
      ]);
      expect(res.body[0]).toMatchObject({
        tickets: 2,
        totalPricePaise: 500000,
        bookedAt: expect.any(String),
        event: { id: eventId, code: 'MINE-1', name: 'Test Event', venue: 'Test Venue', category: 'concert' },
        eventCancelledByOrganiser: false,
      });
    });

    it('keeps showing a deleted event, flagged as cancelled by the organiser only if deleted before it started (S4-21, S4-22)', async () => {
      const cancelled = await insertEvent(t.db, { code: 'CANCELLED-1' });
      const happened = await insertEvent(t.db, { code: 'HAPPENED-1' });
      const userCancelledFirst = await insertEvent(t.db, { code: 'EARLY-1' });
      await book(cancelled.id, 1);
      await book(happened.id, 1);
      const early = await book(userCancelledFirst.id, 1);
      await as(user).post(`/api/bookings/${early.id}/cancel`);
      await as(admin).delete(`/api/events/${cancelled.id}`);
      await as(admin).delete(`/api/events/${userCancelledFirst.id}`);
      await startEvent(happened.id);
      await as(admin).delete(`/api/events/${happened.id}`);

      const res = await as(user).get('/api/bookings/me');
      const byCode = Object.fromEntries(
        res.body.map((b: { event: { code: string }; eventCancelledByOrganiser: boolean }) => [
          b.event.code,
          b.eventCancelledByOrganiser,
        ]),
      );

      expect(byCode).toEqual({ 'CANCELLED-1': true, 'HAPPENED-1': false, 'EARLY-1': true });
    });

    it('requires a login', async () => {
      expect((await request(app).get('/api/bookings/me')).status).toBe(401);
    });
  });

  describe('DELETE /api/events/:id with bookings', () => {
    it("cancels an upcoming event's confirmed bookings and returns their seats (S4-23)", async () => {
      const { id: eventId } = await insertEvent(t.db, { seatsAvailable: 10 });
      const a = await book(eventId, 2);
      const b = await book(eventId, 3);

      expect((await as(admin).delete(`/api/events/${eventId}`)).status).toBe(204);

      expect([await statusOf(a.id), await statusOf(b.id)]).toEqual(['cancelled', 'cancelled']);
      expect(await seatsOf(t.db, eventId)).toBe(10);
    });

    it("leaves a started event's bookings exactly as they were (S4-24)", async () => {
      const { id: eventId } = await insertEvent(t.db, { seatsAvailable: 10 });
      const a = await book(eventId, 2);
      await startEvent(eventId);

      expect((await as(admin).delete(`/api/events/${eventId}`)).status).toBe(204);

      expect(await statusOf(a.id)).toBe('confirmed');
      expect(await seatsOf(t.db, eventId)).toBe(8);
    });

    it('is all or nothing: if marking the event deleted fails, its bookings stay confirmed and seats unchanged (S4-25)', async () => {
      const { id: eventId } = await insertEvent(t.db, { seatsAvailable: 10 });
      const a = await book(eventId, 2);
      // Make the last step of the delete fail, after the bookings were cancelled in the same transaction.
      await sql`
        create function fail_on_soft_delete() returns trigger language plpgsql as $$
        begin raise exception 'simulated failure while marking the event deleted'; end $$;
        create trigger fail_on_soft_delete before update of deleted_at on events
        for each row execute function fail_on_soft_delete();
      `.execute(t.db);

      try {
        const res = await as(admin).delete(`/api/events/${eventId}`);

        expect(res.status).toBe(500);
        expect(await statusOf(a.id)).toBe('confirmed');
        expect(await seatsOf(t.db, eventId)).toBe(8);
        const event = await t.db
          .selectFrom('events')
          .select('deletedAt')
          .where('id', '=', eventId)
          .executeTakeFirstOrThrow();
        expect(event.deletedAt).toBeNull();
      } finally {
        await sql`drop trigger fail_on_soft_delete on events; drop function fail_on_soft_delete();`.execute(t.db);
      }
    });
  });
});
