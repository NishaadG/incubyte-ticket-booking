import { registerSchema } from '../auth/auth-schemas.js';
import { ConfigError, readDatabaseUrl, valueOf, type Env } from './load-config.js';

export interface SeedUser {
  name: string;
  email: string;
  password: string;
}

export interface SeedConfig {
  databaseUrl: string;
  admin: SeedUser;
  demoUser: SeedUser;
}

/**
 * Settings for the seed command (ASSUMPTIONS #13). Credentials only ever come from the
 * environment; any missing or invalid one stops the seed with a message naming it. Seed users
 * must meet the same rules as anyone registering (A#1, A#2). The seed doesn't need JWT
 * settings, so it doesn't require them.
 */
export function loadSeedConfig(env: Env): SeedConfig {
  const problems: string[] = [];

  const databaseUrl = readDatabaseUrl(valueOf(env, 'DATABASE_URL'));
  if (!databaseUrl.ok) problems.push(databaseUrl.problem);
  const admin = readSeedUser(env, 'ADMIN', problems);
  const demoUser = readSeedUser(env, 'DEMO_USER', problems);

  if (!databaseUrl.ok || !admin || !demoUser || problems.length > 0) throw new ConfigError(problems);
  return { databaseUrl: databaseUrl.value, admin, demoUser };
}

function readSeedUser(env: Env, prefix: string, problems: string[]): SeedUser | undefined {
  const raw = {
    name: valueOf(env, `${prefix}_NAME`),
    email: valueOf(env, `${prefix}_EMAIL`),
    password: valueOf(env, `${prefix}_PASSWORD`),
  };
  const missing = Object.entries(raw).filter(([, value]) => value === undefined);
  if (missing.length > 0) {
    for (const [field] of missing) problems.push(`${prefix}_${field.toUpperCase()} is required.`);
    return undefined;
  }

  const parsed = registerSchema.safeParse(raw);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      problems.push(`${prefix}_${issue.path.join('_').toUpperCase()}: ${issue.message}`);
    }
    return undefined;
  }
  return parsed.data;
}
