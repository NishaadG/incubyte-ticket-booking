import { Router } from 'express';
import { AppError } from '../http/errors/app-error.js';
import type { Logger } from '../logging/logger.js';

/**
 * Public health check (ASSUMPTIONS #37). The login page polls it while the free API wakes
 * up, and Render's health check uses it. It carries no data, so it needs no login.
 */
export function createHealthRouter(checkDatabase: () => Promise<unknown>, logger: Logger): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    try {
      await checkDatabase();
    } catch (error) {
      logger.error('Health check: database did not answer', { error, method: req.method, path: req.originalUrl });
      throw new AppError({
        status: 503,
        code: 'SERVICE_UNAVAILABLE',
        title: 'Service unavailable',
        detail: 'The service is temporarily unable to reach its database.',
      });
    }
    res.json({ status: 'ok' });
  });

  return router;
}
