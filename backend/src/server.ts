import { Router, type Express } from 'express';
import { sql, type Kysely } from 'kysely';
import { Argon2PasswordHasher, PRODUCTION_HASHING, type HashingCost } from './auth/argon2-password-hasher.js';
import { AuthController } from './auth/auth-controller.js';
import { createAuthGuards, type AuthGuards } from './auth/auth-guards.js';
import { createAuthRouter } from './auth/auth-routes.js';
import { AuthService } from './auth/auth-service.js';
import { JwtTokenService } from './auth/jwt-token-service.js';
import { KyselyUserRepository } from './auth/kysely-user-repository.js';
import { BookingController } from './bookings/booking-controller.js';
import { createBookingRouter } from './bookings/booking-routes.js';
import { BookingService } from './bookings/booking-service.js';
import { KyselyBookingRepository } from './bookings/kysely-booking-repository.js';
import { loadConfig, type Config, type Env } from './config/load-config.js';
import { createDatabase } from './db/database.js';
import type { Database } from './db/schema.js';
import { EventController } from './events/event-controller.js';
import { createEventRouter } from './events/event-routes.js';
import { EventService, type Clock } from './events/event-service.js';
import { KyselyEventRepository } from './events/kysely-event-repository.js';
import { createHealthRouter } from './health/health-routes.js';
import { createApp } from './http/app.js';
import { consoleLogger, type Logger } from './logging/logger.js';

/** Extra routes mounted under /api. Used by tests for routes that exist only in tests. */
export type AdditionalRoutes = (router: Router, guards: AuthGuards) => void;

export interface AppWiring {
  db: Kysely<Database>;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  logger: Logger;
  additionalRoutes?: AdditionalRoutes;
  /** The server clock (A#15). Defaults to the real time. */
  now?: Clock;
  /** Only tests pass this, to hash faster. Defaults to PRODUCTION_HASHING. */
  passwordHashing?: HashingCost;
  /** The frontend origin allowed by CORS (A#29). */
  corsOrigin?: string;
}

/**
 * The composition root: every dependency is created and passed in by hand here (no DI
 * framework), so the whole object graph is visible in one place. Tests call this too, so
 * they exercise exactly the production wiring.
 */
export function buildApp({
  db,
  jwtSecret,
  jwtExpiresInSeconds,
  logger,
  additionalRoutes,
  now = () => new Date(),
  passwordHashing = PRODUCTION_HASHING,
  corsOrigin,
}: AppWiring): Express {
  const auth = new AuthService(
    new KyselyUserRepository(db),
    new Argon2PasswordHasher(passwordHashing),
    new JwtTokenService({ secret: jwtSecret, expiresInSeconds: jwtExpiresInSeconds }),
  );
  const guards = createAuthGuards(auth);

  const apiRouter = Router();
  apiRouter.use(
    '/health',
    createHealthRouter(() => sql`select 1`.execute(db), logger),
  );
  apiRouter.use('/auth', createAuthRouter(new AuthController(auth)));

  const bookingRepository = new KyselyBookingRepository(db);
  const events = new EventService(new KyselyEventRepository(db), bookingRepository, now);
  apiRouter.use('/events', createEventRouter(new EventController(events), guards));

  const bookings = new BookingService(bookingRepository, now);
  apiRouter.use(createBookingRouter(new BookingController(bookings), guards));

  additionalRoutes?.(apiRouter, guards);

  return createApp({ logger, apiRouter, ...(corsOrigin !== undefined && { corsOrigin }) });
}

export interface ServerDependencies {
  /** Starts accepting requests. Injected so tests can check it is never reached with bad settings. */
  listen: (app: Express, port: number) => void;
  logger?: Logger;
}

/**
 * Reads settings, wires the app, and only then starts listening. loadConfig throws on any
 * invalid setting, so a bad setting means no server (ASSUMPTIONS #21).
 */
export function startServer(env: Env, { listen, logger = consoleLogger }: ServerDependencies): Config {
  const config = loadConfig(env);
  const app = buildApp({
    db: createDatabase(config.databaseUrl),
    jwtSecret: config.jwtSecret,
    jwtExpiresInSeconds: config.jwtExpiresInSeconds,
    logger,
    ...(config.corsOrigin !== undefined && { corsOrigin: config.corsOrigin }),
  });
  listen(app, config.port);
  return config;
}
