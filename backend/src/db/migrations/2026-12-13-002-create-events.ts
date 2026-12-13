import { sql, type Kysely } from 'kysely';

/**
 * Events (ASSUMPTIONS #4–#7, #9, #16–#18, #30). The service stores codes trimmed and in
 * uppercase, so a plain unique constraint refuses duplicates; it covers deleted events too,
 * because deleted codes stay taken (#16). The check constraints back up the service rules
 * so even a bug can't store an impossible event (#18's "safety net").
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('events')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('code', 'text', (c) => c.notNull())
    .addColumn('name', 'text', (c) => c.notNull())
    .addColumn('venue', 'text', (c) => c.notNull())
    .addColumn('category', 'text', (c) => c.notNull())
    .addColumn('starts_at', 'timestamptz', (c) => c.notNull())
    .addColumn('price_paise', 'integer', (c) => c.notNull())
    .addColumn('seats_available', 'integer', (c) => c.notNull())
    .addColumn('deleted_at', 'timestamptz')
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addUniqueConstraint('events_code_unique', ['code'])
    .addCheckConstraint('events_category_check', sql`category in ('concert', 'conference', 'sports', 'theatre')`)
    .addCheckConstraint('events_price_range', sql`price_paise between 0 and 100000000`)
    .addCheckConstraint('events_seats_range', sql`seats_available between 0 and 150000`)
    .execute();

  // Lists and search read upcoming, non-deleted events in start order.
  await db.schema.createIndex('events_starts_at_idx').on('events').column('starts_at').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('events').execute();
}
