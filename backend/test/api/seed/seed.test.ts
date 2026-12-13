import { beforeEach, describe, expect, it } from 'vitest';
import { Argon2PasswordHasher } from '../../../src/auth/argon2-password-hasher.js';
import { loadSeedConfig, type SeedConfig } from '../../../src/config/load-seed-config.js';
import { runSeed, SAMPLE_EVENT_CODES, SOLD_OUT_CODE } from '../../../src/seed/seed.js';
import { FAST_TEST_HASHING } from '../../support/fast-hashing.js';
import { TEST_DATABASE_URL, useTestDatabase } from '../../support/test-database.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date();

const ENV = {
  DATABASE_URL: TEST_DATABASE_URL,
  ADMIN_EMAIL: 'Admin@Example.com',
  ADMIN_NAME: 'Demo Admin',
  ADMIN_PASSWORD: 'admin-password-1',
  DEMO_USER_EMAIL: 'demo@example.com',
  DEMO_USER_NAME: 'Demo User',
  DEMO_USER_PASSWORD: 'demo-password-1',
};

describe('seed (Slice 5, A#13, A#34)', () => {
  const t = useTestDatabase();
  const hasher = new Argon2PasswordHasher(FAST_TEST_HASHING);
  let config: SeedConfig;

  beforeEach(() => {
    config = loadSeedConfig(ENV);
  });

  const seed = () => runSeed(t.db, config, { hasher, now: () => NOW });
  const users = () =>
    t.db.selectFrom('users').select(['email', 'name', 'role', 'passwordHash']).orderBy('email').execute();
  const events = () => t.db.selectFrom('events').selectAll().orderBy('code').execute();
  const soldOut = () =>
    t.db.selectFrom('events').selectAll().where('code', '=', SOLD_OUT_CODE).executeTakeFirstOrThrow();

  it('creates the admin and the demo user from the environment, with lowercase emails (S5-01, S5-02)', async () => {
    await seed();

    expect((await users()).map(({ email, name, role }) => ({ email, name, role }))).toEqual([
      { email: 'admin@example.com', name: 'Demo Admin', role: 'admin' },
      { email: 'demo@example.com', name: 'Demo User', role: 'user' },
    ]);
    for (const u of await users())
      expect(
        await hasher.verify(u.passwordHash, u.role === 'admin' ? ENV.ADMIN_PASSWORD : ENV.DEMO_USER_PASSWORD),
      ).toBe(true);
  });

  it('updates the admin and demo user when they already exist, including their passwords (S5-01, S5-02)', async () => {
    await seed();
    await t.db
      .updateTable('users')
      .set({ role: 'user', name: 'Changed' })
      .where('email', '=', 'admin@example.com')
      .execute();

    config = loadSeedConfig({ ...ENV, ADMIN_NAME: 'New Admin Name', ADMIN_PASSWORD: 'a-new-admin-password' });
    await seed();

    const admin = (await users()).find((u) => u.email === 'admin@example.com');
    expect(admin).toMatchObject({ name: 'New Admin Name', role: 'admin' });
    expect(await hasher.verify(admin?.passwordHash ?? '', 'a-new-admin-password')).toBe(true);
    expect(await users()).toHaveLength(2);
  });

  it.each(Object.keys(ENV).filter((k) => k !== 'DATABASE_URL'))(
    'stops with a message naming %s when it is missing (S5-03)',
    (name) => {
      expect(() => loadSeedConfig({ ...ENV, [name]: undefined })).toThrow(new RegExp(name));
    },
  );

  it('refuses seed passwords that break the registration rules (A#2)', () => {
    expect(() => loadSeedConfig({ ...ENV, DEMO_USER_PASSWORD: 'short' })).toThrow(/DEMO_USER_PASSWORD/);
  });

  it('creates sample events in all four categories, 1 to 4 months ahead of when it runs (S5-04)', async () => {
    await seed();

    const all = await events();
    expect(all.map((e) => e.code).sort()).toEqual([...SAMPLE_EVENT_CODES].sort());
    expect(new Set(all.map((e) => e.category))).toEqual(new Set(['concert', 'conference', 'sports', 'theatre']));
    for (const e of all) {
      const daysAhead = (e.startsAt.getTime() - NOW.getTime()) / DAY;
      expect(daysAhead).toBeGreaterThanOrEqual(28);
      expect(daysAhead).toBeLessThanOrEqual(125);
    }
  });

  it('sells out one sample by booking all its seats as the demo user (S5-05)', async () => {
    await seed();

    const event = await soldOut();
    expect(event.seatsAvailable).toBe(0);
    const bookings = await t.db.selectFrom('bookings').selectAll().where('eventId', '=', event.id).execute();
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({
      status: 'confirmed',
      totalPricePaise: event.pricePaise * (bookings[0]?.tickets ?? 0),
    });
    const demo = await t.db
      .selectFrom('users')
      .select('id')
      .where('email', '=', 'demo@example.com')
      .executeTakeFirstOrThrow();
    expect(bookings[0]?.userId).toBe(demo.id);
  });

  it('duplicates nothing and leaves other edits to samples alone when run again (S5-06)', async () => {
    await seed();
    const [first] = await events();
    await t.db
      .updateTable('events')
      .set({ name: 'Renamed by an admin' })
      .where('id', '=', first?.id ?? '')
      .execute();

    await seed();

    expect(await events()).toHaveLength(SAMPLE_EVENT_CODES.length);
    expect(await t.db.selectFrom('bookings').selectAll().execute()).toHaveLength(1);
    expect((await events()).find((e) => e.id === first?.id)?.name).toBe('Renamed by an admin');
  });

  it('restores deleted samples and sells the sold-out one out again (S5-07, A#34)', async () => {
    await seed();
    const event = await soldOut();
    // An admin deletes it: its booking is cancelled and the seats come back (A#16).
    await t.db
      .updateTable('bookings')
      .set({ status: 'cancelled', cancelledAt: NOW })
      .where('eventId', '=', event.id)
      .execute();
    await t.db.updateTable('events').set({ deletedAt: NOW, seatsAvailable: 4 }).where('id', '=', event.id).execute();

    await seed();

    const restored = await soldOut();
    expect(restored).toMatchObject({ id: event.id, deletedAt: null, seatsAvailable: 0 });
    const statuses = (await t.db.selectFrom('bookings').select('status').where('eventId', '=', event.id).execute()).map(
      (b) => b.status,
    );
    expect(statuses.sort()).toEqual(['cancelled', 'confirmed']);
  });
});
