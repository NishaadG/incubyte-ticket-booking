import { Router } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../../src/http/app.js';
import { AppError } from '../../../src/http/errors/app-error.js';
import type { Logger } from '../../../src/logging/logger.js';

const PROBLEM_JSON = /^application\/problem\+json/;

function testRouter() {
  const router = Router();
  router.post('/echo', (req, res) => {
    res.json(req.body);
  });
  router.get('/conflict', () => {
    throw new AppError({
      status: 409,
      code: 'EVENT_CODE_TAKEN',
      title: 'Event code already in use',
      detail: 'Event code COLDPLAY-27 is already in use.',
      errors: [{ field: 'code', message: 'Already in use.' }],
    });
  });
  router.get('/crash', () => {
    throw new Error('database password is hunter2 at /srv/app/secret.ts');
  });
  router.get('/async-crash', async () => {
    throw new Error('async failure with internal details');
  });
  return router;
}

describe('error handling', () => {
  let logger: Logger;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    logger = { error: vi.fn() };
    app = createApp({ logger, apiRouter: testRouter() });
  });

  it('returns errors thrown as AppError as problem+json with their status, code and field errors', async () => {
    const res = await request(app).get('/api/conflict');

    expect(res.status).toBe(409);
    expect(res.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(res.body).toEqual({
      type: '/problems/event-code-taken',
      title: 'Event code already in use',
      status: 409,
      detail: 'Event code COLDPLAY-27 is already in use.',
      code: 'EVENT_CODE_TAKEN',
      errors: [{ field: 'code', message: 'Already in use.' }],
    });
  });

  it('returns 404 problem+json for a route that does not exist, not an HTML page', async () => {
    const res = await request(app).get('/api/no-such-route');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(res.body).toMatchObject({ status: 404, code: 'ROUTE_NOT_FOUND' });
  });

  it('returns 400 problem+json for a body that is not valid JSON, not an HTML page', async () => {
    const res = await request(app).post('/api/echo').set('Content-Type', 'application/json').send('{"tickets": 2,');

    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(res.body).toMatchObject({ status: 400, code: 'MALFORMED_JSON' });
  });

  it('returns 413 problem+json for a body over the size limit, not an HTML page', async () => {
    const tooLarge = JSON.stringify({ padding: 'x'.repeat(200 * 1024) });
    const res = await request(app).post('/api/echo').set('Content-Type', 'application/json').send(tooLarge);

    expect(res.status).toBe(413);
    expect(res.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(res.body).toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
  });

  it('reports other client errors from the body parser with their own 4xx status, not as a 500', async () => {
    const res = await request(app)
      .post('/api/echo')
      .set('Content-Type', 'application/json; charset=no-such-charset')
      .send('{"tickets": 2}');

    expect(res.status).toBe(415);
    expect(res.headers['content-type']).toMatch(PROBLEM_JSON);
    expect(res.body).toMatchObject({ status: 415, code: 'UNSUPPORTED_MEDIA_TYPE' });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('still accepts a valid JSON body', async () => {
    const res = await request(app).post('/api/echo').send({ tickets: 2 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ tickets: 2 });
  });

  describe('unexpected errors', () => {
    it('returns a generic 500 problem that reveals nothing about the real error', async () => {
      const res = await request(app).get('/api/crash');

      expect(res.status).toBe(500);
      expect(res.headers['content-type']).toMatch(PROBLEM_JSON);
      expect(res.body).toEqual({
        type: '/problems/internal-error',
        title: 'Internal server error',
        status: 500,
        code: 'INTERNAL_ERROR',
      });
      expect(res.text).not.toContain('hunter2');
      expect(res.text).not.toContain('secret.ts');
      expect(res.text).not.toContain('at ');
    });

    it('logs the real error on the server with the request method and path', async () => {
      await request(app).get('/api/crash');

      expect(logger.error).toHaveBeenCalledTimes(1);
      expect(logger.error).toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({
          error: expect.objectContaining({ message: 'database password is hunter2 at /srv/app/secret.ts' }),
          method: 'GET',
          path: '/api/crash',
        }),
      );
    });

    it('handles a rejected promise from an async route the same way', async () => {
      const res = await request(app).get('/api/async-crash');

      expect(res.status).toBe(500);
      expect(res.body).toMatchObject({ code: 'INTERNAL_ERROR' });
      expect(res.text).not.toContain('internal details');
      expect(logger.error).toHaveBeenCalledTimes(1);
    });

    it('does not log expected errors such as a 404', async () => {
      await request(app).get('/api/no-such-route');

      expect(logger.error).not.toHaveBeenCalled();
    });
  });
});
