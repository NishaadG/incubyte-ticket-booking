import { Router } from 'express';
import type { AuthGuards } from '../auth/auth-guards.js';
import type { EventController } from './event-controller.js';

/** Every event endpoint needs a login (A#14); changes need an admin. */
export function createEventRouter(controller: EventController, { requireLogin, requireAdmin }: AuthGuards): Router {
  const router = Router();
  router.use(requireLogin);

  router.get('/', controller.list);
  router.get('/search', controller.search);
  router.get('/:id', controller.get);
  router.post('/', requireAdmin, controller.create);
  router.put('/:id', requireAdmin, controller.update);
  router.post('/:id/add-seats', requireAdmin, controller.addSeats);
  router.delete('/:id', requireAdmin, controller.delete);

  return router;
}
