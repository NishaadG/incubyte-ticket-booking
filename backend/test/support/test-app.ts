import type { Kysely } from 'kysely';
import type { Database } from '../../src/db/schema.js';
import { buildApp, type AdditionalRoutes } from '../../src/server.js';
import type { Logger } from '../../src/logging/logger.js';
import { FAST_TEST_HASHING } from './fast-hashing.js';

/** Test-only signing secret (32 characters, as A#21 requires). */
export const TEST_JWT_SECRET = 'test-secret-'.padEnd(32, 'x');

const silentLogger: Logger = { error: () => undefined };

/** The real app, wired exactly as in production, against the test database. */
export function createTestApp(db: Kysely<Database>, additionalRoutes?: AdditionalRoutes) {
  return buildApp({
    db,
    jwtSecret: TEST_JWT_SECRET,
    jwtExpiresInSeconds: 3600,
    logger: silentLogger,
    passwordHashing: FAST_TEST_HASHING,
    ...(additionalRoutes && { additionalRoutes }),
  });
}
