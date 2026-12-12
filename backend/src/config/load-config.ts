/**
 * Reads and validates the app's settings from environment variables, once, at startup.
 *
 * This is the only place that knows about environment variable names. Everything else
 * receives a typed `Config`. If any setting is invalid the app must not start, so this
 * throws a `ConfigError` listing every problem found (ASSUMPTIONS #21).
 */

export interface Config {
  port: number;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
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

export function loadConfig(env: Env): Config {
  const problems: string[] = [];

  const jwtSecret = valueOf(env, 'JWT_SECRET');
  if (jwtSecret === undefined) {
    problems.push('JWT_SECRET is required.');
  } else if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    problems.push(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long.`);
  }

  const expiresIn = valueOf(env, 'JWT_EXPIRES_IN') ?? DEFAULT_JWT_EXPIRES_IN;
  const jwtExpiresInSeconds = parseDurationToSeconds(expiresIn);
  if (jwtExpiresInSeconds === undefined) {
    problems.push(
      `JWT_EXPIRES_IN must be a positive whole number followed by s, m, h or d (for example 24h); got "${expiresIn}".`,
    );
  }

  const rawPort = valueOf(env, 'PORT');
  const port = rawPort === undefined ? DEFAULT_PORT : parsePort(rawPort);
  if (port === undefined) {
    problems.push(`PORT must be a whole number from 1 to 65535; got "${rawPort}".`);
  }

  if (problems.length > 0 || jwtSecret === undefined || jwtExpiresInSeconds === undefined || port === undefined) {
    throw new ConfigError(problems);
  }

  return { port, jwtSecret, jwtExpiresInSeconds };
}

/** An empty value counts as not set, matching how `.env` files are usually written. */
function valueOf(env: Env, name: string): string | undefined {
  const value = env[name];
  return value === undefined || value === '' ? undefined : value;
}

function parseDurationToSeconds(value: string): number | undefined {
  const match = /^(\d+)([smhd])$/.exec(value);
  if (!match) return undefined;
  const amount = Number(match[1]);
  if (amount <= 0) return undefined;
  return amount * SECONDS_PER_UNIT[match[2] as keyof typeof SECONDS_PER_UNIT];
}

function parsePort(value: string): number | undefined {
  if (!/^\d+$/.test(value)) return undefined;
  const port = Number(value);
  return port >= 1 && port <= 65535 ? port : undefined;
}
