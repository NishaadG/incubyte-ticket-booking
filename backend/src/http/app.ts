import cors from 'cors';
import express, { type Express, type Router } from 'express';
import type { Logger } from '../logging/logger.js';
import { createErrorHandler, routeNotFound } from './errors/error-handler.js';

export interface AppDependencies {
  logger: Logger;
  /** All API routes, mounted under /api. */
  apiRouter: Router;
  /** The only other origin allowed to call the API (the frontend). None: same-origin only. */
  corsOrigin?: string;
}

/** Largest accepted JSON body; anything bigger gets 413 PAYLOAD_TOO_LARGE. */
const JSON_BODY_LIMIT = '100kb';

/**
 * Builds the Express app from its dependencies. It doesn't start listening, so tests
 * can drive it directly with Supertest.
 */
export function createApp({ logger, apiRouter, corsOrigin }: AppDependencies): Express {
  const app = express();

  if (corsOrigin !== undefined) {
    // Login is a Bearer token, not a cookie, so no credentials mode is needed (A#21).
    // A list (not a plain string) so the header is sent only when the request's origin matches.
    app.use(cors({ origin: [corsOrigin], allowedHeaders: ['Authorization', 'Content-Type'], maxAge: 600 }));
  }
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use('/api', apiRouter);

  app.use(routeNotFound);
  app.use(createErrorHandler(logger));

  return app;
}
