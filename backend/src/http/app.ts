import express, { type Express, type Router } from 'express';
import type { Logger } from '../logging/logger.js';
import { createErrorHandler, routeNotFound } from './errors/error-handler.js';

export interface AppDependencies {
  logger: Logger;
  /** All API routes, mounted under /api. */
  apiRouter: Router;
}

/** Largest accepted JSON body; anything bigger gets 413 PAYLOAD_TOO_LARGE. */
const JSON_BODY_LIMIT = '100kb';

/**
 * Builds the Express app from its dependencies. It doesn't start listening, so tests
 * can drive it directly with Supertest.
 */
export function createApp({ logger, apiRouter }: AppDependencies): Express {
  const app = express();

  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use('/api', apiRouter);

  app.use(routeNotFound);
  app.use(createErrorHandler(logger));

  return app;
}
