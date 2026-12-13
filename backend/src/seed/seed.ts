import type { Kysely } from 'kysely';
import type { PasswordHasher } from '../auth/password-hasher.js';
import { BookingService } from '../bookings/booking-service.js';
import { KyselyBookingRepository } from '../bookings/kysely-booking-repository.js';
import type { SeedConfig, SeedUser } from '../config/load-seed-config.js';
import type { Category, Database, Role } from '../db/schema.js';
import { ConflictError } from '../domain/errors.js';
import type { Clock } from '../events/event-service.js';

const DAY = 24 * 60 * 60 * 1000;

interface SampleEvent {
  code: string;
  name: string;
  venue: string;
  category: Category;
  /** Days after the seed first runs: spread over 1–4 months so the demo stays populated (A#13). */
  daysAhead: number;
  pricePaise: number;
  seats: number;
}

/** Sold out by the seed itself: created with a few seats, all booked by the demo user (A#13). */
export const SOLD_OUT_CODE = 'SEED-PITCH-NIGHT';

const SAMPLES: SampleEvent[] = [
  {
    code: 'SEED-MONSOON-BEATS',
    name: 'Monsoon Beats Live',
    venue: 'NSCI Dome, Mumbai',
    category: 'concert',
    daysAhead: 30,
    pricePaise: 150000,
    seats: 400,
  },
  {
    code: 'SEED-DEV-SUMMIT',
    name: 'Dev Summit India',
    venue: 'BIEC, Bengaluru',
    category: 'conference',
    daysAhead: 45,
    pricePaise: 299900,
    seats: 300,
  },
  {
    code: 'SEED-DERBY-FINAL',
    name: 'City Derby Football Final',
    venue: 'Salt Lake Stadium, Kolkata',
    category: 'sports',
    daysAhead: 60,
    pricePaise: 80000,
    seats: 1000,
  },
  {
    code: 'SEED-HAMLET',
    name: 'Hamlet',
    venue: 'Prithvi Theatre, Mumbai',
    category: 'theatre',
    daysAhead: 75,
    pricePaise: 60000,
    seats: 120,
  },
  {
    code: SOLD_OUT_CODE,
    name: 'Startup Pitch Night',
    venue: 'T-Hub, Hyderabad',
    category: 'conference',
    daysAhead: 90,
    pricePaise: 50000,
    seats: 4,
  },
  {
    code: 'SEED-JAZZ-BY-THE-BAY',
    name: 'Jazz by the Bay',
    venue: 'Carter Road Amphitheatre, Mumbai',
    category: 'concert',
    daysAhead: 105,
    pricePaise: 120000,
    seats: 200,
  },
];

export const SAMPLE_EVENT_CODES = SAMPLES.map((s) => s.code);

export interface SeedDependencies {
  hasher: PasswordHasher;
  now: Clock;
}

/**
 * Creates or refreshes the demo data (ASSUMPTIONS #13, #34). Safe to run again: users are
 * updated in place; samples are only created if missing, restored if deleted, and the
 * sold-out sample is sold out again. Nothing else about existing samples is changed.
 */
export async function runSeed(
  db: Kysely<Database>,
  config: SeedConfig,
  { hasher, now }: SeedDependencies,
): Promise<void> {
  await upsertUser(db, hasher, config.admin, 'admin');
  const demoUserId = await upsertUser(db, hasher, config.demoUser, 'user');

  for (const sample of SAMPLES) await ensureSample(db, sample, now());

  await sellOut(db, demoUserId, now);
}

async function upsertUser(db: Kysely<Database>, hasher: PasswordHasher, user: SeedUser, role: Role): Promise<string> {
  const passwordHash = await hasher.hash(user.password);
  const existing = await db
    .selectFrom('users')
    .select('id')
    .where((eb) => eb(eb.fn('lower', ['email']), '=', user.email))
    .executeTakeFirst();

  if (existing) {
    await db.updateTable('users').set({ name: user.name, passwordHash, role }).where('id', '=', existing.id).execute();
    return existing.id;
  }
  const created = await db
    .insertInto('users')
    .values({ name: user.name, email: user.email, passwordHash, role })
    .returning('id')
    .executeTakeFirstOrThrow();
  return created.id;
}

async function ensureSample(db: Kysely<Database>, sample: SampleEvent, now: Date): Promise<void> {
  const existing = await db
    .selectFrom('events')
    .select(['id', 'deletedAt'])
    .where('code', '=', sample.code)
    .executeTakeFirst();

  if (!existing) {
    const { daysAhead, seats, ...fields } = sample;
    await db
      .insertInto('events')
      .values({ ...fields, startsAt: eveningInIndia(now, daysAhead), seatsAvailable: seats })
      .execute();
  } else if (existing.deletedAt !== null) {
    // Restore rather than recreate: the code stays the same, so A#16's "codes stay taken" holds.
    await db.updateTable('events').set({ deletedAt: null }).where('id', '=', existing.id).execute();
  }
}

/** Books every remaining seat of the sold-out sample as the demo user, through the normal booking rules. */
async function sellOut(db: Kysely<Database>, demoUserId: string, now: Clock): Promise<void> {
  const event = await db
    .selectFrom('events')
    .select(['id', 'seatsAvailable'])
    .where('code', '=', SOLD_OUT_CODE)
    .executeTakeFirstOrThrow();
  if (event.seatsAvailable === 0) return;

  try {
    await new BookingService(new KyselyBookingRepository(db), now).book(demoUserId, event.id, event.seatsAvailable);
  } catch (error) {
    // Started, or seats changed in the meantime: nothing to sell out this run.
    if (!(error instanceof ConflictError)) throw error;
  }
}

/** 19:30 IST (14:00 UTC) on the day `days` after `now`. */
function eveningInIndia(now: Date, days: number): Date {
  const date = new Date(now.getTime() + days * DAY);
  date.setUTCHours(14, 0, 0, 0);
  return date;
}
