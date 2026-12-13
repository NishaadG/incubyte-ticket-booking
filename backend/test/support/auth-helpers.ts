import type { Kysely } from 'kysely';
import request from 'supertest';
import type { Database, Role } from '../../src/db/schema.js';

let counter = 0;

/** An Express app or a running HTTP server: anything Supertest can send requests to. */
type App = Parameters<typeof request>[0];

/** Registers a user through the API (then promotes them in the database if needed) and returns their token. */
export async function loginAs(app: App, db: Kysely<Database>, role: Role = 'user'): Promise<string> {
  counter += 1;
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: `${role} ${counter}`, email: `${role}${counter}@example.com`, password: 'correct horse' });
  const { token, user } = res.body as { token: string; user: { id: string } };
  if (role === 'admin') await db.updateTable('users').set({ role: 'admin' }).where('id', '=', user.id).execute();
  return token;
}
