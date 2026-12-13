import request from 'supertest';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { createDatabase } from '../../src/db/database.js';
import { buildApp } from '../../src/server.js';
import { createTestApp, TEST_JWT_SECRET } from '../support/test-app.js';
import { useTestDatabase } from '../support/test-database.js';

describe('GET /api/health (A#37)', () => {
  const t = useTestDatabase();

  it('answers 200 { status: "ok" } without a login when the database answers', async () => {
    const res = await request(createTestApp(t.db)).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  describe('when the database does not answer', () => {
    // Nothing listens on port 1, so every query fails quickly with "connection refused".
    const unreachableDb = createDatabase('postgres://postgres:postgres@127.0.0.1:1/unreachable_test');
    const logger = { error: vi.fn() };
    const app = buildApp({ db: unreachableDb, jwtSecret: TEST_JWT_SECRET, jwtExpiresInSeconds: 3600, logger });

    afterAll(async () => {
      await unreachableDb.destroy();
    });

    it('answers 503 problem+json SERVICE_UNAVAILABLE and logs the real error', async () => {
      const res = await request(app).get('/api/health');

      expect(res.status).toBe(503);
      expect(res.headers['content-type']).toMatch(/^application\/problem\+json/);
      expect(res.body).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
      expect(res.text).not.toMatch(/ECONNREFUSED|127\.0\.0\.1/);
      expect(logger.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ error: expect.anything() }),
      );
    });
  });
});
