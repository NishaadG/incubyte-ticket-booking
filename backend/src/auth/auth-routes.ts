import { Router } from 'express';
import type { AuthController } from './auth-controller.js';

/** Public routes: the only endpoints that don't need a login (ASSUMPTIONS #14). */
export function createAuthRouter(controller: AuthController): Router {
  const router = Router();
  router.post('/register', controller.register);
  router.post('/login', controller.login);
  return router;
}
