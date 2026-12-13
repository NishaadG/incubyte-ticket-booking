import { createServer, type Server } from 'node:http';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loginAs } from '../../support/auth-helpers.js';
import { insertEvent, seatsOf } from '../../support/event-helpers.js';
import { createTestApp } from '../../support/test-app.js';
import { useTestDatabase } from '../../support/test-database.js';

/**
 * The classic oversell: requests that all read "5 left" at the same moment and all book.
 * Real PostgreSQL, a pool of 20 connections (more than the requests fired at once, so they
 * truly overlap) and one HTTP server, repeated over several rounds (ASSUMPTIONS #18).
 */
describe('booking the last seats at the same moment', () => {
  const t = useTestDatabase();
  const ROUNDS = 5;
  const SEATS_LEFT = 5;
  const REQUESTS = 10;

  let server: Server;
  let token: string;

  beforeAll(() => {
    server = createServer(createTestApp(t.db)).listen(0);
  });

  afterAll(() => {
    server.close();
  });

  it(`never oversells: ${REQUESTS} one-ticket requests for ${SEATS_LEFT} seats, ${ROUNDS} rounds`, async () => {
    token = await loginAs(server, t.db, 'user');

    for (let round = 1; round <= ROUNDS; round++) {
      const { id } = await insertEvent(t.db, { seatsAvailable: SEATS_LEFT });

      const responses = await Promise.all(
        Array.from({ length: REQUESTS }, () =>
          request(server).post(`/api/events/${id}/book`).set('Authorization', `Bearer ${token}`).send({ tickets: 1 }),
        ),
      );

      const statuses = responses.map((r) => r.status);
      const confirmed = await t.db
        .selectFrom('bookings')
        .select((eb) => eb.fn.countAll<number>().as('count'))
        .where('eventId', '=', id)
        .where('status', '=', 'confirmed')
        .executeTakeFirstOrThrow();

      const outcome = {
        round,
        succeeded: statuses.filter((s) => s === 201).length,
        refused: responses.filter((r) => r.status === 409 && r.body.code === 'INSUFFICIENT_SEATS').length,
        seatsLeft: await seatsOf(t.db, id),
        confirmedBookings: confirmed.count,
      };
      expect(outcome).toEqual({ round, succeeded: 5, refused: 5, seatsLeft: 0, confirmedBookings: 5 });
    }
  });
});
