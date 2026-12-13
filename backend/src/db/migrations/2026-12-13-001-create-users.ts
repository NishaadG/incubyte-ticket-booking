import { sql, type Kysely } from 'kysely';

/**
 * Users (ASSUMPTIONS #1, #13). Emails are stored in lowercase by the service; the unique
 * index on lower(email) makes the database refuse case-only duplicates even if something
 * bypasses the service.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('name', 'text', (c) => c.notNull())
    .addColumn('email', 'text', (c) => c.notNull())
    .addColumn('password_hash', 'text', (c) => c.notNull())
    .addColumn('role', 'text', (c) => c.notNull().defaultTo('user'))
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addCheckConstraint('users_role_check', sql`role in ('user', 'admin')`)
    .execute();

  await db.schema
    .createIndex('users_email_unique')
    .on('users')
    .columns([sql`lower(email)`])
    .unique()
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('users').execute();
}
