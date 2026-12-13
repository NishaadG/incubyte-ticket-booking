import type { RequestHandler } from 'express';
import { currentUser } from '../auth/auth-guards.js';
import { eventIdSchema } from '../events/event-schemas.js';
import { parseRequest } from '../http/validation.js';
import { bookingIdSchema, bookTicketsSchema } from './booking-schemas.js';
import type { BookingService } from './booking-service.js';

/** HTTP edge of bookings: login is checked by the router, ids and bodies here (400), then the service. */
export class BookingController {
  constructor(private readonly bookings: BookingService) {}

  book: RequestHandler = async (req, res) => {
    const { id } = parseRequest(eventIdSchema, req.params);
    const { tickets } = parseRequest(bookTicketsSchema, req.body);
    res.status(201).json(await this.bookings.book(currentUser(res).id, id, tickets));
  };

  cancel: RequestHandler = async (req, res) => {
    const { id } = parseRequest(bookingIdSchema, req.params);
    res.json(await this.bookings.cancel(currentUser(res).id, id));
  };

  mine: RequestHandler = async (_req, res) => {
    res.json(await this.bookings.listForUser(currentUser(res).id));
  };
}
