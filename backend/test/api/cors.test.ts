import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/server.js';
import { FAST_TEST_HASHING } from '../support/fast-hashing.js';
import { TEST_JWT_SECRET } from '../support/test-app.js';
import { useTestDatabase } from '../support/test-database.js';

const FRONTEND = 'https://ticket-booking-web.onrender.com';

describe('CORS (A#29, A#37)', () => {
  const t = useTestDatabase();
  const app = (corsOrigin?: string) =>
    buildApp({
      db: t.db,
      jwtSecret: TEST_JWT_SECRET,
      jwtExpiresInSeconds: 3600,
      logger: { error: () => undefined },
      passwordHashing: FAST_TEST_HASHING,
      ...(corsOrigin && { corsOrigin }),
    });

  it('answers the configured frontend’s preflight, allowing the Authorization header', async () => {
    const res = await request(app(FRONTEND))
      .options('/api/events')
      .set('Origin', FRONTEND)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization,content-type');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe(FRONTEND);
    expect(res.headers['access-control-allow-headers']?.toLowerCase()).toContain('authorization');
  });

  it('lets the configured frontend read responses', async () => {
    const res = await request(app(FRONTEND)).get('/api/health').set('Origin', FRONTEND);

    expect(res.headers['access-control-allow-origin']).toBe(FRONTEND);
  });

  it('gives any other origin no CORS permission', async () => {
    const res = await request(app(FRONTEND)).get('/api/health').set('Origin', 'https://evil.example');

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sends no CORS headers at all when no origin is configured (same-origin only, e.g. local dev)', async () => {
    const res = await request(app()).get('/api/health').set('Origin', FRONTEND);

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
