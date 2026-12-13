import type { RequestHandler } from 'express';
import { currentUser } from '../auth/auth-guards.js';
import { eventIdSchema } from '../events/event-schemas.js';
import { parseRequest } from '../http/validation.js';
import { bookTicketsSchema } from './booking-schemas.js';
import type { BookingService } from './booking-service.js';

/** HTTP edge of bookings: login is checked by the router, ids and bodies here (400), then the service. */
export class BookingController {
  constructor(private readonly bookings: BookingService) {}

  book: RequestHandler = async (req, res) => {
    const { id } = parseRequest(eventIdSchema, req.params);
    const { tickets } = parseRequest(bookTicketsSchema, req.body);
    res.status(201).json(await this.bookings.book(currentUser(res).id, id, tickets));
  };
}
