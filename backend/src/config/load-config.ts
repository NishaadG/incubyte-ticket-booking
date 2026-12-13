/**
 * Reads and validates the app's settings from environment variables, once, at startup.
 *
 * This is the only place that knows about environment variable names. Everything else
 * receives a typed `Config`. If any setting is invalid the app must not start, so this
 * throws a `ConfigError` listing every problem found (ASSUMPTIONS #21).
 */

export interface Config {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  /** The frontend's origin, allowed by CORS. Unset means same-origin only (A#29). */
  corsOrigin?: string;
}

export type Env = Record<string, string | undefined>;

export class ConfigError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid configuration:\n- ${problems.join('\n- ')}`);
    this.name = 'ConfigError';
  }
}

const MIN_JWT_SECRET_LENGTH = 32;
const DEFAULT_JWT_EXPIRES_IN = '24h';
const DEFAULT_PORT = 3000;
const SECONDS_PER_UNIT = { s: 1, m: 60, h: 60 * 60, d: 24 * 60 * 60 } as const;

/** A setting is either read successfully or produces a problem message. */
export type Setting<T> = { ok: true; value: T } | { ok: false; problem: string };

export function loadConfig(env: Env): Config {
  const port = readPort(valueOf(env, 'PORT'));
  const databaseUrl = readDatabaseUrl(valueOf(env, 'DATABASE_URL'));
  const jwtSecret = readJwtSecret(valueOf(env, 'JWT_SECRET'));
  const jwtExpiresInSeconds = readJwtExpiresIn(valueOf(env, 'JWT_EXPIRES_IN'));
  const corsOrigin = readCorsOrigin(valueOf(env, 'CORS_ORIGIN'));

  if (!port.ok || !databaseUrl.ok || !jwtSecret.ok || !jwtExpiresInSeconds.ok || !corsOrigin.ok) {
    const problems = [port, databaseUrl, jwtSecret, jwtExpiresInSeconds, corsOrigin].flatMap((s) =>
      s.ok ? [] : [s.problem],
    );
    throw new ConfigError(problems);
  }

  return {
    port: port.value,
    databaseUrl: databaseUrl.value,
    jwtSecret: jwtSecret.value,
    jwtExpiresInSeconds: jwtExpiresInSeconds.value,
    ...(corsOrigin.value !== undefined && { corsOrigin: corsOrigin.value }),
  };
}

/** A bare origin such as https://app.example.com: no path, no trailing slash, no wildcard. */
function readCorsOrigin(value: string | undefined): Setting<string | undefined> {
  if (value === undefined) return { ok: true, value: undefined };
  if (!/^https?:\/\/[^/\s*]+$/.test(value)) {
    return {
      ok: false,
      problem: `CORS_ORIGIN must be a bare origin like https://app.example.com (no path or trailing slash); got "${value}".`,
    };
  }
  return { ok: true, value };
}

export function readDatabaseUrl(value: string | undefined): Setting<string> {
  if (value === undefined) return { ok: false, problem: 'DATABASE_URL is required.' };
  if (!/^postgres(ql)?:\/\/\S+$/.test(value)) {
    return { ok: false, problem: 'DATABASE_URL must be a PostgreSQL URL starting with postgres:// or postgresql://.' };
  }
  return { ok: true, value };
}

/** An empty value counts as not set, matching how `.env` files are usually written. */
export function valueOf(env: Env, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value === '' ? undefined : value;
}

function readJwtSecret(value: string | undefined): Setting<string> {
  if (value === undefined) return { ok: false, problem: 'JWT_SECRET is required.' };
  if (value.length < MIN_JWT_SECRET_LENGTH) {
    return { ok: false, problem: `JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long.` };
  }
  return { ok: true, value };
}

function readJwtExpiresIn(value: string | undefined): Setting<number> {
  const duration = value ?? DEFAULT_JWT_EXPIRES_IN;
  const match = /^(\d+)([smhd])$/.exec(duration);
  const amount = Number(match?.[1]);
  if (!match || amount <= 0) {
    return {
      ok: false,
      problem: `JWT_EXPIRES_IN must be a positive whole number followed by s, m, h or d (for example 24h); got "${duration}".`,
    };
  }
  return { ok: true, value: amount * SECONDS_PER_UNIT[match[2] as keyof typeof SECONDS_PER_UNIT] };
}

function readPort(value: string | undefined): Setting<number> {
  if (value === undefined) return { ok: true, value: DEFAULT_PORT };
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    return { ok: false, problem: `PORT must be a whole number from 1 to 65535; got "${value}".` };
  }
  return { ok: true, value: port };
}
