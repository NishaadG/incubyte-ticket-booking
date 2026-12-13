import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../../src/config/load-config.js';

const VALID_SECRET = 'a'.repeat(32);
const VALID_DATABASE_URL = 'postgres://app:pw@localhost:5432/ticket_booking';

function envWith(overrides: Record<string, string | undefined> = {}) {
  return { JWT_SECRET: VALID_SECRET, DATABASE_URL: VALID_DATABASE_URL, ...overrides };
}

describe('loadConfig', () => {
  describe('JWT_SECRET', () => {
    it('rejects a missing secret with an error that names JWT_SECRET', () => {
      expect(() => loadConfig(envWith({ JWT_SECRET: undefined }))).toThrow(ConfigError);
      expect(() => loadConfig(envWith({ JWT_SECRET: undefined }))).toThrow(/JWT_SECRET/);
    });

    it('rejects an empty secret', () => {
      expect(() => loadConfig(envWith({ JWT_SECRET: '' }))).toThrow(/JWT_SECRET/);
    });

    it('rejects a 31-character secret', () => {
      expect(() => loadConfig(envWith({ JWT_SECRET: 'a'.repeat(31) }))).toThrow(/JWT_SECRET.*32/);
    });

    it('accepts a 32-character secret', () => {
      expect(loadConfig(envWith({ JWT_SECRET: 'b'.repeat(32) })).jwtSecret).toBe('b'.repeat(32));
    });
  });

  describe('JWT_EXPIRES_IN', () => {
    it('defaults to 24 hours when not set', () => {
      expect(loadConfig(envWith()).jwtExpiresInSeconds).toBe(24 * 60 * 60);
    });

    it.each([
      ['45s', 45],
      ['30m', 30 * 60],
      ['12h', 12 * 60 * 60],
      ['7d', 7 * 24 * 60 * 60],
    ])('accepts the duration %s', (value, seconds) => {
      expect(loadConfig(envWith({ JWT_EXPIRES_IN: value })).jwtExpiresInSeconds).toBe(seconds);
    });

    it('treats an empty value as not set, so the default applies', () => {
      expect(loadConfig(envWith({ JWT_EXPIRES_IN: '' })).jwtExpiresInSeconds).toBe(24 * 60 * 60);
    });

    it.each(['soon', '24', '0h', '-5m', '1.5h', '10w'])('rejects the invalid duration %j', (value) => {
      expect(() => loadConfig(envWith({ JWT_EXPIRES_IN: value }))).toThrow(/JWT_EXPIRES_IN/);
    });
  });

  describe('PORT', () => {
    it('defaults to 3000 when not set', () => {
      expect(loadConfig(envWith()).port).toBe(3000);
    });

    it('accepts a valid port', () => {
      expect(loadConfig(envWith({ PORT: '8080' })).port).toBe(8080);
    });

    it.each(['abc', '0', '65536', '80.5'])('rejects the invalid port %j', (value) => {
      expect(() => loadConfig(envWith({ PORT: value }))).toThrow(/PORT/);
    });
  });

  describe('DATABASE_URL', () => {
    it('rejects a missing database URL with an error that names DATABASE_URL', () => {
      expect(() => loadConfig(envWith({ DATABASE_URL: undefined }))).toThrow(/DATABASE_URL/);
    });

    it.each(['postgres://app:pw@localhost:5432/db', 'postgresql://app:pw@db.example.com/db?sslmode=require'])(
      'accepts the PostgreSQL URL %s',
      (value) => {
        expect(loadConfig(envWith({ DATABASE_URL: value })).databaseUrl).toBe(value);
      },
    );

    it.each(['localhost:5432/db', 'mysql://app:pw@localhost/db', 'not a url'])(
      'rejects %j, which is not a PostgreSQL URL',
      (value) => {
        expect(() => loadConfig(envWith({ DATABASE_URL: value }))).toThrow(/DATABASE_URL/);
      },
    );
  });

  describe('CORS_ORIGIN (A#29)', () => {
    it('is optional: unset means same-origin only, with no CORS headers', () => {
      expect(loadConfig(envWith()).corsOrigin).toBeUndefined();
    });

    it.each(['https://ticket-booking-web.onrender.com', 'http://localhost:5173'])('accepts the origin %s', (origin) => {
      expect(loadConfig(envWith({ CORS_ORIGIN: origin })).corsOrigin).toBe(origin);
    });

    it.each(['https://site.example/', 'https://site.example/app', 'site.example', '*'])(
      'rejects %j, which is not a bare http(s) origin',
      (value) => {
        expect(() => loadConfig(envWith({ CORS_ORIGIN: value }))).toThrow(/CORS_ORIGIN/);
      },
    );
  });

  it('reports every invalid setting at once, not just the first', () => {
    const attempt = () => loadConfig({ JWT_SECRET: 'short', JWT_EXPIRES_IN: 'soon', PORT: 'abc' });
    expect(attempt).toThrow(/JWT_SECRET/);
    expect(attempt).toThrow(/JWT_EXPIRES_IN/);
    expect(attempt).toThrow(/PORT/);
  });
});
