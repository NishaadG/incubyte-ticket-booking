import type { Migration } from 'kysely/migration';
import * as createUsers from './2026-12-13-001-create-users.js';
import * as createEvents from './2026-12-13-002-create-events.js';
import * as createBookings from './2026-12-13-003-create-bookings.js';

/**
 * Every migration, in order. Listed explicitly rather than discovered from the folder, so
 * the same list works under tsx, Vitest and the compiled build (and on Windows paths).
 * Names sort by date; add new migrations at the end.
 */
export const migrations: Record<string, Migration> = {
  '2026-12-13-001-create-users': createUsers,
  '2026-12-13-002-create-events': createEvents,
  '2026-12-13-003-create-bookings': createBookings,
};
