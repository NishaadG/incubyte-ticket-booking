import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { server } from '../test/msw-server';
import { ApiError, createApiClient } from './client';

const BASE = 'http://api.test';

const problem = (status: number, body: object) =>
  HttpResponse.json(
    { type: '/problems/x', title: 'T', status, ...body },
    {
      status,
      headers: { 'Content-Type': 'application/problem+json' },
    },
  );

describe('createApiClient', () => {
  const client = (overrides: Partial<Parameters<typeof createApiClient>[0]> = {}) =>
    createApiClient({ baseUrl: BASE, getToken: () => 'tok-123', onUnauthorized: vi.fn(), ...overrides });

  it('sends JSON with the Bearer token and returns the parsed body', async () => {
    let seen: { auth: string | null; body: unknown } | undefined;
    server.use(
      http.post(`${BASE}/api/events/e1/book`, async ({ request }) => {
        seen = { auth: request.headers.get('Authorization'), body: await request.json() };
        return HttpResponse.json({ id: 'b1' }, { status: 201 });
      }),
    );

    const result = await client().request<{ id: string }>('POST', '/events/e1/book', { tickets: 2 });

    expect(result).toEqual({ id: 'b1' });
    expect(seen).toEqual({ auth: 'Bearer tok-123', body: { tickets: 2 } });
  });

  it('sends no Authorization header when logged out', async () => {
    let auth: string | null = 'unset';
    server.use(
      http.get(`${BASE}/api/health`, ({ request }) => {
        auth = request.headers.get('Authorization');
        return HttpResponse.json({ status: 'ok' });
      }),
    );

    await client({ getToken: () => undefined }).request('GET', '/health');

    expect(auth).toBeNull();
  });

  it('returns undefined for 204 No Content', async () => {
    server.use(http.delete(`${BASE}/api/events/e1`, () => new HttpResponse(null, { status: 204 })));

    await expect(client().request('DELETE', '/events/e1')).resolves.toBeUndefined();
  });

  it('turns a problem+json response into an ApiError with status, code and field errors (A#19)', async () => {
    server.use(
      http.post(`${BASE}/api/events`, () =>
        problem(409, {
          code: 'EVENT_CODE_TAKEN',
          detail: 'Taken.',
          errors: [{ field: 'code', message: 'Already in use.' }],
        }),
      ),
    );

    const error = await client()
      .request('POST', '/events', {})
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: 'EVENT_CODE_TAKEN', detail: 'Taken.' });
    expect((error as ApiError).fieldErrors()).toEqual({ code: 'Already in use.' });
  });

  it('on any 401 tells the app the session is over, then throws (A#21, S6-05)', async () => {
    const onUnauthorized = vi.fn();
    server.use(http.get(`${BASE}/api/bookings/me`, () => problem(401, { code: 'UNAUTHENTICATED' })));

    await expect(client({ onUnauthorized }).request('GET', '/bookings/me')).rejects.toMatchObject({ status: 401 });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('does not end the session for a wrong-password 401 at login', async () => {
    const onUnauthorized = vi.fn();
    server.use(http.post(`${BASE}/api/auth/login`, () => problem(401, { code: 'INVALID_CREDENTIALS' })));

    await expect(client({ onUnauthorized }).request('POST', '/auth/login', {})).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('reports a network failure as an ApiError with status 0', async () => {
    server.use(http.get(`${BASE}/api/health`, () => HttpResponse.error()));

    await expect(client().request('GET', '/health')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});
