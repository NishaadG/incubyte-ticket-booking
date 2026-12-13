import { createServer, type Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loginAs } from '../../support/auth-helpers.js';
import { insertEvent, seatsOf } from '../../support/event-helpers.js';
import { createTestApp } from '../../support/test-app.js';
import { useTestDatabase } from '../../support/test-database.js';

/**
 * Deleting an event while bookings or cancellations happen on it (ASSUMPTIONS #16, #18).
 * Real PostgreSQL with a 20-connection pool and one HTTP server, so requests truly overlap.
 */
describe('deleting an event while bookings and cancellations happen', () => {
  const t = useTestDatabase();
  let server: Server;
  let admin: string;
  let user: string;

  beforeAll(() => {
    server = createServer(createTestApp(t.db)).listen(0);
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(async () => {
    admin = await loginAs(server, t.db, 'admin');
    user = await loginAs(server, t.db, 'user');
  });

  const book = (eventId: string, tickets = 1) =>
    request(server).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${user}`).send({ tickets });
  const deleteEvent = (eventId: string) =>
    request(server).delete(`/api/events/${eventId}`).set('Authorization', `Bearer ${admin}`);
  const cancel = (bookingId: string) =>
    request(server).post(`/api/bookings/${bookingId}/cancel`).set('Authorization', `Bearer ${user}`);
  const confirmedBookingsOf = async (eventId: string) =>
    (
      await t.db
        .selectFrom('bookings')
        .select('id')
        .where('eventId', '=', eventId)
        .where('status', '=', 'confirmed')
        .execute()
    ).length;

  it('book, then delete: the booking ends up cancelled and every seat is back', async () => {
    const { id } = await insertEvent(t.db, { seatsAvailable: 10 });

    expect((await book(id, 3)).status).toBe(201);
    expect((await deleteEvent(id)).status).toBe(204);

    expect(await confirmedBookingsOf(id)).toBe(0);
    expect(await seatsOf(t.db, id)).toBe(10);
  });

  it('delete, then book: the booking is refused with 404 and seats stay as they were', async () => {
    const { id } = await insertEvent(t.db, { seatsAvailable: 10 });

    expect((await deleteEvent(id)).status).toBe(204);
    expect((await book(id, 3)).status).toBe(404);

    expect(await seatsOf(t.db, id)).toBe(10);
  });

  it('delete and bookings at the same moment: no confirmed booking survives and every seat is back (5 rounds)', async () => {
    for (let round = 1; round <= 5; round++) {
      const { id } = await insertEvent(t.db, { seatsAvailable: 20 });

      const [deleted, ...bookings] = await Promise.all([deleteEvent(id), ...Array.from({ length: 8 }, () => book(id))]);

      const outcome = {
        round,
        deleteStatus: deleted.status,
        bookingStatuses: [...new Set(bookings.map((b) => b.status))].filter((s) => s !== 201 && s !== 404),
        confirmedLeft: await confirmedBookingsOf(id),
        seats: await seatsOf(t.db, id),
      };
      expect(outcome).toEqual({ round, deleteStatus: 204, bookingStatuses: [], confirmedLeft: 0, seats: 20 });
    }
  });

  it('cancel and delete at the same moment: never a deadlock, tickets returned exactly once (10 rounds)', async () => {
    for (let round = 1; round <= 10; round++) {
      const { id } = await insertEvent(t.db, { seatsAvailable: 10 });
      const booked = await book(id, 4);
      expect(booked.status).toBe(201);

      const [cancelled, deleted] = await Promise.all([cancel(booked.body.id as string), deleteEvent(id)]);

      const outcome = {
        round,
        // Whichever goes second sees the booking already cancelled; neither may fail with a 500.
        cancelOk:
          cancelled.status === 200 || (cancelled.status === 409 && cancelled.body.code === 'BOOKING_ALREADY_CANCELLED'),
        deleteStatus: deleted.status,
        confirmedLeft: await confirmedBookingsOf(id),
        seats: await seatsOf(t.db, id),
      };
      expect(outcome).toEqual({ round, cancelOk: true, deleteStatus: 204, confirmedLeft: 0, seats: 10 });
    }
  });
});
