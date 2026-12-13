import type { Migration } from 'kysely/migration';

/**
 * Every migration, in order. Listed explicitly rather than discovered from the folder, so
 * the same list works under tsx, Vitest and the compiled build (and on Windows paths).
 * Names sort by date; add new migrations at the end.
 */
export const migrations: Record<string, Migration> = {};
