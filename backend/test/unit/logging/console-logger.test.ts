import { afterEach, describe, expect, it, vi } from 'vitest';
import { consoleLogger } from '../../../src/logging/logger.js';

describe('consoleLogger', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function captureLine(): () => Record<string, unknown> {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    return () => {
      expect(spy).toHaveBeenCalledTimes(1);
      return JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<string, unknown>;
    };
  }

  it('writes one structured JSON line with level, time, message and context', () => {
    const line = captureLine();

    consoleLogger.error('Unhandled error', { method: 'GET', path: '/api/events' });

    expect(line()).toMatchObject({
      level: 'error',
      time: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
      message: 'Unhandled error',
      method: 'GET',
      path: '/api/events',
    });
  });

  it('expands Error objects so their message and stack are not lost', () => {
    const line = captureLine();

    consoleLogger.error('Unhandled error', { error: new TypeError('boom') });

    expect(line()).toMatchObject({
      error: { name: 'TypeError', message: 'boom', stack: expect.stringContaining('boom') },
    });
  });

  it('works without a context', () => {
    const line = captureLine();

    consoleLogger.error('Something failed');

    expect(line()).toMatchObject({ level: 'error', message: 'Something failed' });
  });
});
