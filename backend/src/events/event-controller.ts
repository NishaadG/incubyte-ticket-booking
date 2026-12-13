import type { Request, RequestHandler, Response } from 'express';
import { currentUser } from '../auth/auth-guards.js';
import { addSeatsSchema } from '../bookings/booking-schemas.js';
import { ForbiddenError } from '../domain/errors.js';
import { parseRequest } from '../http/validation.js';
import {
  createEventSchema,
  eventIdSchema,
  listQuerySchema,
  parseUpdateEvent,
  searchQuerySchema,
} from './event-schemas.js';
import type { EventService } from './event-service.js';

/**
 * HTTP edge of events. Each handler checks in the agreed order (A#28): login and role are
 * checked by the router's guards, then the id and body here (400), then the service
 * decides 404 and 409.
 */
export class EventController {
  constructor(private readonly events: EventService) {}

  list: RequestHandler = async (req, res) => {
    rejectIncludePastForNonAdmins(req, res);
    const { includePast } = parseRequest(listQuerySchema, req.query);
    res.json(await this.events.list({ includePast }));
  };

  search: RequestHandler = async (req, res) => {
    rejectIncludePastForNonAdmins(req, res);
    const { includePast, ...filters } = parseRequest(searchQuerySchema, req.query);
    res.json(await this.events.search(filters, { includePast }));
  };

  get: RequestHandler = async (req, res) => {
    const { id } = parseRequest(eventIdSchema, req.params);
    res.json(await this.events.get(id));
  };

  create: RequestHandler = async (req, res) => {
    const event = parseRequest(createEventSchema, req.body);
    res.status(201).json(await this.events.create(event));
  };

  update: RequestHandler = async (req, res) => {
    const { id } = parseRequest(eventIdSchema, req.params);
    const patch = parseUpdateEvent(req.body);
    res.json(await this.events.update(id, patch));
  };

  addSeats: RequestHandler = async (req, res) => {
    const { id } = parseRequest(eventIdSchema, req.params);
    const { seats } = parseRequest(addSeatsSchema, req.body);
    res.json(await this.events.addSeats(id, seats));
  };

  delete: RequestHandler = async (req, res) => {
    const { id } = parseRequest(eventIdSchema, req.params);
    await this.events.delete(id);
    res.status(204).end();
  };
}

/** includePast is admin-only: any non-admin use is refused, never silently ignored (A#15). */
function rejectIncludePastForNonAdmins(req: Request, res: Response): void {
  if ('includePast' in req.query && currentUser(res).role !== 'admin') {
    throw new ForbiddenError({
      code: 'FORBIDDEN',
      title: 'Forbidden',
      detail: 'includePast is only available to admins.',
    });
  }
}
