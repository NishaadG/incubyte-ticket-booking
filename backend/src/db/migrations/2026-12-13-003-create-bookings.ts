import { sql, type Kysely } from 'kysely';

/**
 * Bookings (brief's booking record, ASSUMPTIONS #9, #11, #12, #16). total_price_paise is
 * bigint: ₹10 lakh × 150,000 tickets is beyond 32 bits. Bookings are never deleted, so the
 * foreign keys refuse removing a user or event that has any.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('bookings')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (c) => c.notNull().references('users.id').onDelete('restrict'))
    .addColumn('event_id', 'uuid', (c) => c.notNull().references('events.id').onDelete('restrict'))
    .addColumn('tickets', 'integer', (c) => c.notNull())
    .addColumn('total_price_paise', 'bigint', (c) => c.notNull())
    .addColumn('status', 'text', (c) => c.notNull().defaultTo('confirmed'))
    .addColumn('booked_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('cancelled_at', 'timestamptz')
    .addCheckConstraint('bookings_tickets_positive', sql`tickets >= 1`)
    .addCheckConstraint('bookings_total_not_negative', sql`total_price_paise >= 0`)
    .addCheckConstraint('bookings_status_check', sql`status in ('confirmed', 'cancelled')`)
    .execute();

  // My Bookings reads by user; deleting an event cancels by event (#16).
  await db.schema.createIndex('bookings_user_id_idx').on('bookings').column('user_id').execute();
  await db.schema.createIndex('bookings_event_id_idx').on('bookings').column('event_id').execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('bookings').execute();
}
