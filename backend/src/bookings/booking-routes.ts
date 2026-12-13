import { Router } from 'express';
import type { AuthGuards } from '../auth/auth-guards.js';
import type { BookingController } from './booking-controller.js';

/** Booking endpoints, mounted under /api. All need a login (A#14). */
export function createBookingRouter(controller: BookingController, { requireLogin }: AuthGuards): Router {
  const router = Router();
  router.post('/events/:id/book', requireLogin, controller.book);
  return router;
}
