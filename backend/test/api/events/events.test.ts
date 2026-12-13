import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { loginAs } from '../../support/auth-helpers.js';
import { createTestApp } from '../../support/test-app.js';
import { useTestDatabase } from '../../support/test-database.js';

const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * DAY);

describe('events API (Slice 3)', () => {
  const t = useTestDatabase();
  let app: ReturnType<typeof createTestApp>;
  let admin: string;
  let user: string;

  beforeEach(async () => {
    app = createTestApp(t.db);
    admin = await loginAs(app, t.db, 'admin');
    user = await loginAs(app, t.db, 'user');
  });

  const body = (overrides: Record<string, unknown> = {}) => ({
    code: 'coldplay-27',
    name: 'Coldplay Live',
    venue: 'DY Patil Stadium',
    category: 'concert',
    startsAt: inDays(30).toISOString(),
    pricePaise: 250000,
    seatsAvailable: 100,
    ...overrides,
  });

  const as = (token: string) => ({
    get: (path: string) => request(app).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, data: object) => request(app).post(path).set('Authorization', `Bearer ${token}`).send(data),
    put: (path: string, data: object) => request(app).put(path).set('Authorization', `Bearer ${token}`).send(data),
    delete: (path: string) => request(app).delete(path).set('Authorization', `Bearer ${token}`),
  });

  const create = async (overrides: Record<string, unknown> = {}) => {
    const res = await as(admin).post('/api/events', body(overrides));
    expect(res.status).toBe(201);
    return res.body as { id: string; code: string };
  };

  /** Inserts directly, bypassing the no-past-events rule, to set up started events. */
  const insertDirectly = (overrides: Record<string, unknown>) =>
    t.db
      .insertInto('events')
      .values({
        code: `D-${randomUUID().slice(0, 8)}`.toUpperCase(),
        name: 'Direct',
        venue: 'Somewhere',
        category: 'sports',
        startsAt: inDays(5),
        pricePaise: 1000,
        seatsAvailable: 10,
        ...overrides,
      })
      .returning('id')
      .executeTakeFirstOrThrow();

  const codesOf = (res: { body: { code: string }[] }) => res.body.map((e) => e.code);

  describe('POST /api/events', () => {
    it('lets an admin create an event, returning it with its id, the code in uppercase and paise (S3-01, S3-02)', async () => {
      const startsAt = '2031-03-01T19:30:00+05:30';
      const res = await as(admin).post('/api/events', body({ code: '  coldplay-27 ', startsAt }));

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        code: 'COLDPLAY-27',
        name: 'Coldplay Live',
        venue: 'DY Patil Stadium',
        category: 'concert',
        startsAt: '2031-03-01T14:00:00.000Z',
        pricePaise: 250000,
        seatsAvailable: 100,
      });
    });

    it('rejects a code that clashes in any letter case with 409 EVENT_CODE_TAKEN on the code field (S3-03)', async () => {
      await create({ code: 'COLDPLAY-27' });

      const res = await as(admin).post('/api/events', body({ code: 'coldplay-27', name: 'Other' }));

      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: 'EVENT_CODE_TAKEN', errors: [{ field: 'code' }] });
    });

    it.each([
      ['a malformed code (S3-02)', { code: 'NO SPACES' }, 'code'],
      ['an unknown category (S3-04)', { category: 'opera' }, 'category'],
      ['a start time without an offset (S3-05)', { startsAt: '2031-03-01T19:30:00' }, 'startsAt'],
      ['a negative price (S3-06)', { pricePaise: -1 }, 'pricePaise'],
      ['0 starting seats (S3-07)', { seatsAvailable: 0 }, 'seatsAvailable'],
      ['150,001 starting seats (S3-07)', { seatsAvailable: 150001 }, 'seatsAvailable'],
      ['a blank name (S3-08)', { name: '  ' }, 'name'],
    ])('rejects %s with 400', async (_label, overrides, field) => {
      const res = await as(admin).post('/api/events', body(overrides));

      expect(res.status).toBe(400);
      expect((res.body as { errors: { field: string }[] }).errors.map((e) => e.field)).toEqual([field]);
    });

    it('rejects a start time in the past with 400 EVENT_IN_PAST, using the server clock (S3-05)', async () => {
      const res = await as(admin).post('/api/events', body({ startsAt: new Date(Date.now() - 60_000).toISOString() }));

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ code: 'EVENT_IN_PAST' });
    });

    it('accepts a free event and 150,000 starting seats (S3-06, S3-07)', async () => {
      await create({ pricePaise: 0, seatsAvailable: 150000 });
    });

    it('returns 403 to a non-admin, even with an invalid body, and 401 without a login (S3-09, A#28)', async () => {
      expect((await as(user).post('/api/events', body())).status).toBe(403);
      expect((await as(user).post('/api/events', { nonsense: true })).status).toBe(403);
      expect((await request(app).post('/api/events').send(body())).status).toBe(401);
    });
  });

  describe('PUT /api/events/:id', () => {
    it('changes only the fields sent (S3-10)', async () => {
      const { id } = await create();

      const res = await as(admin).put(`/api/events/${id}`, { venue: 'Wankhede Stadium' });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id, venue: 'Wankhede Stadium', name: 'Coldplay Live', seatsAvailable: 100 });
    });

    it('rejects a seat field with 400 SEATS_NOT_EDITABLE pointing to add-seats, changing nothing (S3-11)', async () => {
      const { id } = await create();

      const res = await as(admin).put(`/api/events/${id}`, { name: 'Renamed', seatsAvailable: 500 });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ code: 'SEATS_NOT_EDITABLE', errors: [{ field: 'seatsAvailable' }] });
      expect(res.body.detail).toMatch(/add-seats/);
      expect((await as(user).get(`/api/events/${id}`)).body).toMatchObject({
        name: 'Coldplay Live',
        seatsAvailable: 100,
      });
    });

    it("rejects another event's code, including a deleted event's, but allows keeping its own (S3-12)", async () => {
      const { id } = await create({ code: 'MINE-1' });
      await create({ code: 'TAKEN-1' });
      const gone = await create({ code: 'GONE-1' });
      await as(admin).delete(`/api/events/${gone.id}`);

      expect((await as(admin).put(`/api/events/${id}`, { code: 'taken-1' })).status).toBe(409);
      expect((await as(admin).put(`/api/events/${id}`, { code: 'GONE-1' })).status).toBe(409);
      expect((await as(admin).put(`/api/events/${id}`, { code: 'MINE-1', name: 'Same code' })).status).toBe(200);
    });

    it('rejects moving the start time into the past, changing nothing (S3-13)', async () => {
      const { id } = await create();

      const res = await as(admin).put(`/api/events/${id}`, { startsAt: new Date(Date.now() - 60_000).toISOString() });

      expect(res.status).toBe(400);
      expect(res.body).toMatchObject({ code: 'EVENT_IN_PAST' });
    });

    it('lets an event that has started have its other fields edited (S3-14)', async () => {
      const { id } = await insertDirectly({ startsAt: new Date(Date.now() - DAY) });

      const res = await as(admin).put(`/api/events/${id}`, { venue: 'Fixed typo' });

      expect(res.status).toBe(200);
      expect(res.body.venue).toBe('Fixed typo');
    });

    it("refuses to change a started event's start time with 409 EVENT_STARTED, changing nothing (S3-14a)", async () => {
      const startedAt = new Date(Date.now() - DAY);
      const { id } = await insertDirectly({ startsAt: startedAt });

      const res = await as(admin).put(`/api/events/${id}`, { startsAt: inDays(7).toISOString(), venue: 'Elsewhere' });

      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ code: 'EVENT_STARTED' });
      expect((await as(user).get(`/api/events/${id}`)).body).toMatchObject({
        startsAt: startedAt.toISOString(),
        venue: 'Somewhere',
      });
    });

    it('still accepts resending a started event its current start time (A#31)', async () => {
      const startedAt = new Date(Date.now() - DAY);
      const { id } = await insertDirectly({ startsAt: startedAt });

      const res = await as(admin).put(`/api/events/${id}`, { startsAt: startedAt.toISOString(), name: 'Renamed' });

      expect(res.status).toBe(200);
      expect(res.body.name).toBe('Renamed');
    });

    it('returns 404 for unknown and deleted events, 400 for a malformed id, 403 to non-admins (S3-15)', async () => {
      const { id } = await create();
      await as(admin).delete(`/api/events/${id}`);

      expect((await as(admin).put(`/api/events/${id}`, { name: 'x' })).status).toBe(404);
      expect((await as(admin).put(`/api/events/${randomUUID()}`, { name: 'x' })).status).toBe(404);
      expect((await as(admin).put('/api/events/not-a-uuid', { name: 'x' })).status).toBe(400);
      expect((await as(user).put(`/api/events/${id}`, { name: 'x' })).status).toBe(403);
    });
  });

  describe('DELETE /api/events/:id', () => {
    it('soft-deletes: 204, then gone from the list, search and includePast (S3-16)', async () => {
      const { id } = await create();

      expect((await as(admin).delete(`/api/events/${id}`)).status).toBe(204);

      expect((await as(user).get('/api/events')).body).toEqual([]);
      expect((await as(user).get('/api/events/search?name=coldplay')).body).toEqual([]);
      expect((await as(admin).get('/api/events?includePast=true')).body).toEqual([]);
      expect(await t.db.selectFrom('events').select('deletedAt').executeTakeFirst()).toMatchObject({
        deletedAt: expect.any(Date),
      });
    });

    it('answers GET, PUT and DELETE on a deleted event exactly as for an unknown one (S3-17)', async () => {
      const { id } = await create();
      await as(admin).delete(`/api/events/${id}`);
      const unknown = randomUUID();

      for (const [deleted, missing] of [
        [await as(user).get(`/api/events/${id}`), await as(user).get(`/api/events/${unknown}`)],
        [
          await as(admin).put(`/api/events/${id}`, { name: 'x' }),
          await as(admin).put(`/api/events/${unknown}`, { name: 'x' }),
        ],
        [await as(admin).delete(`/api/events/${id}`), await as(admin).delete(`/api/events/${unknown}`)],
      ]) {
        expect(deleted?.status).toBe(404);
        expect(deleted?.body).toEqual(missing?.body);
      }
    });

    it("keeps a deleted event's code taken (S3-18)", async () => {
      const { id } = await create({ code: 'GONE-1' });
      await as(admin).delete(`/api/events/${id}`);

      expect((await as(admin).post('/api/events', body({ code: 'GONE-1' }))).status).toBe(409);
    });

    it('returns 403 to a non-admin (S3-19)', async () => {
      const { id } = await create();

      expect((await as(user).delete(`/api/events/${id}`)).status).toBe(403);
    });
  });

  describe('GET /api/events', () => {
    it('lists only upcoming events, earliest first, then by name (S3-20)', async () => {
      await create({ code: 'LATER', startsAt: inDays(20).toISOString() });
      const soon = inDays(10).toISOString();
      await create({ code: 'SOON-B', name: 'Beta', startsAt: soon });
      await create({ code: 'SOON-A', name: 'Alpha', startsAt: soon });
      await insertDirectly({ code: 'STARTED', startsAt: new Date(Date.now() - 1000) });

      expect(codesOf(await as(user).get('/api/events'))).toEqual(['SOON-A', 'SOON-B', 'LATER']);
    });

    it('still lists sold-out events (S3-21)', async () => {
      await insertDirectly({ code: 'SOLD-OUT', seatsAvailable: 0 });

      expect(codesOf(await as(user).get('/api/events'))).toEqual(['SOLD-OUT']);
    });

    it('shows admins started and past events with includePast=true, but never deleted ones (S3-22)', async () => {
      await create({ code: 'UPCOMING' });
      await insertDirectly({ code: 'PAST', startsAt: new Date(Date.now() - 10 * DAY) });
      await insertDirectly({ code: 'DELETED', startsAt: new Date(Date.now() - 5 * DAY), deletedAt: new Date() });

      expect(codesOf(await as(admin).get('/api/events?includePast=true'))).toEqual(['PAST', 'UPCOMING']);
      expect(codesOf(await as(admin).get('/api/events?includePast=false'))).toEqual(['UPCOMING']);
    });

    it.each(['true', 'false', 'yes'])(
      'returns 403 FORBIDDEN to a non-admin sending includePast=%s (S3-23)',
      async (value) => {
        const res = await as(user).get(`/api/events?includePast=${value}`);

        expect(res.status).toBe(403);
        expect(res.body).toMatchObject({ code: 'FORBIDDEN' });
      },
    );

    it('rejects an admin sending includePast with a value other than true or false (A#27)', async () => {
      expect((await as(admin).get('/api/events?includePast=yes')).status).toBe(400);
    });

    it('requires a login (A#14)', async () => {
      expect((await request(app).get('/api/events')).status).toBe(401);
    });
  });

  describe('GET /api/events/search', () => {
    beforeEach(async () => {
      await create({
        code: 'COLD',
        name: 'Coldplay Live',
        venue: 'DY Patil Stadium',
        category: 'concert',
        pricePaise: 250000,
        startsAt: inDays(10).toISOString(),
      });
      await create({
        code: 'TECH',
        name: 'TechConf',
        venue: 'Jio World Centre',
        category: 'conference',
        pricePaise: 500000,
        startsAt: inDays(20).toISOString(),
      });
      await create({
        code: 'IPL',
        name: 'IPL Final',
        venue: 'Wankhede Stadium',
        category: 'sports',
        pricePaise: 150000,
        startsAt: inDays(30).toISOString(),
      });
    });

    const search = async (query: string) => codesOf(await as(user).get(`/api/events/search?${query}`));

    it('matches part of the name or venue, ignoring letter case; category must match exactly (S3-24)', async () => {
      expect(await search('name=coldPLAY')).toEqual(['COLD']);
      expect(await search('venue=stadium')).toEqual(['COLD', 'IPL']);
      expect(await search('category=sports')).toEqual(['IPL']);
    });

    it('treats % and _ in a search as plain characters, not wildcards', async () => {
      expect(await search('name=%25')).toEqual([]);
      expect(await search('name=_')).toEqual([]);
    });

    it('includes both ends of the date and price ranges (S3-25)', async () => {
      const startOf = async (code: string) =>
        (await t.db.selectFrom('events').select('startsAt').where('code', '=', code).executeTakeFirstOrThrow())
          .startsAt;
      const from = (await startOf('COLD')).toISOString();
      const to = (await startOf('TECH')).toISOString();

      expect(await search(`from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`)).toEqual(['COLD', 'TECH']);
      expect(await search('minPrice=150000&maxPrice=250000')).toEqual(['COLD', 'IPL']);
    });

    it('requires every filter to match, and with none returns exactly the list (S3-26)', async () => {
      expect(await search('venue=stadium&maxPrice=200000')).toEqual(['IPL']);
      expect((await as(user).get('/api/events/search')).body).toEqual((await as(user).get('/api/events')).body);
    });

    it.each([
      'from=2031-02-01T00:00:00Z&to=2031-01-01T00:00:00Z',
      'minPrice=500&maxPrice=100',
      'minPrice=-1',
      'from=2031-01-01T00:00:00',
      'category=opera',
      'colour=red',
    ])('rejects %s with 400 (S3-27)', async (query) => {
      expect((await as(user).get(`/api/events/search?${query}`)).status).toBe(400);
    });

    it('returns 403 to a non-admin sending includePast (S3-23)', async () => {
      expect((await as(user).get('/api/events/search?includePast=true')).status).toBe(403);
    });
  });

  describe('GET /api/events/:id', () => {
    it('returns an event, including one that has started, to any logged-in user (S3-28, A#32)', async () => {
      const { id } = await insertDirectly({ code: 'STARTED', startsAt: new Date(Date.now() - DAY) });

      const res = await as(user).get(`/api/events/${id}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id, code: 'STARTED' });
    });

    it('returns 404 EVENT_NOT_FOUND for an unknown event and 400 for a malformed id (S3-28, A#30)', async () => {
      const missing = await as(user).get(`/api/events/${randomUUID()}`);
      expect(missing.status).toBe(404);
      expect(missing.body).toMatchObject({ code: 'EVENT_NOT_FOUND' });

      expect((await as(user).get('/api/events/not-a-uuid')).status).toBe(400);
    });
  });
});
