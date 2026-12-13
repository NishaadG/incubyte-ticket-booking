import { describe, expect, it, vi } from 'vitest';
import { ConfigError } from '../../../src/config/load-config.js';
import { startServer } from '../../../src/server.js';

const VALID_ENV = {
  JWT_SECRET: 'a'.repeat(32),
  DATABASE_URL: 'postgres://app:pw@localhost:5432/ticket_booking',
  PORT: '4123',
};

describe('startServer', () => {
  it('refuses to start, without listening, when a setting is invalid', () => {
    const listen = vi.fn();

    expect(() => startServer({ ...VALID_ENV, JWT_SECRET: 'too-short' }, { listen })).toThrow(ConfigError);
    expect(listen).not.toHaveBeenCalled();
  });

  it('refuses to start, without listening, when JWT_SECRET is missing', () => {
    const listen = vi.fn();

    expect(() => startServer({ PORT: '4123' }, { listen })).toThrow(/JWT_SECRET/);
    expect(listen).not.toHaveBeenCalled();
  });

  it('starts listening on the configured port once the settings are valid', () => {
    const listen = vi.fn();

    startServer(VALID_ENV, { listen });

    expect(listen).toHaveBeenCalledTimes(1);
    expect(listen).toHaveBeenCalledWith(expect.any(Function), 4123);
  });
});
