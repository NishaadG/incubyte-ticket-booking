import { z } from 'zod';
import { CATEGORIES } from '../db/schema.js';
import { ValidationError } from '../domain/errors.js';
import { parseRequest } from '../http/validation.js';
import type { EventPatch } from './event-repository.js';

const MAX_PRICE_PAISE = 100_000_000; // ₹10 lakh (A#30)
const MAX_SEATS = 150_000; // (A#7, A#17)

/** ISO 8601 with an offset (`Z` or `+05:30`), turned into a moment in time (A#8). */
const timestamp = z.iso
  .datetime({ offset: true, error: 'Use an ISO 8601 timestamp with an offset, e.g. 2027-01-15T19:30:00+05:30.' })
  .transform((value) => new Date(value));

const eventFields = {
  code: z
    .string({ error: 'Code is required.' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{3,20}$/, 'Use 3 to 20 characters: A-Z, 0-9 and -.'),
  name: z.string({ error: 'Name is required.' }).trim().min(1, 'Name is required.').max(200, 'At most 200 characters.'),
  venue: z
    .string({ error: 'Venue is required.' })
    .trim()
    .min(1, 'Venue is required.')
    .max(200, 'At most 200 characters.'),
  category: z.enum(CATEGORIES, { error: `Must be one of: ${CATEGORIES.join(', ')}.` }),
  startsAt: timestamp,
  pricePaise: z
    .number({ error: 'Price is required, in paise.' })
    .int('Must be a whole number of paise.')
    .min(0, 'Must be 0 or more.')
    .max(MAX_PRICE_PAISE, `Must be at most ${MAX_PRICE_PAISE} paise.`),
};

/** POST /api/events (A#4–#9, #17, #30). */
export const createEventSchema = z.strictObject({
  ...eventFields,
  seatsAvailable: z
    .number({ error: 'Starting seats are required.' })
    .int('Must be a whole number.')
    .min(1, 'Must be at least 1.')
    .max(MAX_SEATS, `Must be at most ${MAX_SEATS}.`),
});

const updateEventSchema = z
  .strictObject(eventFields)
  .partial()
  .refine((patch) => Object.keys(patch).length > 0, 'Send at least one field to change.');

const SEAT_FIELDS = ['seatsAvailable', 'seats'];

/**
 * PUT /api/events/:id: a partial update (A#31). A seat field gets its own clear error
 * pointing to add-seats rather than being ignored or reported as unknown (A#17).
 */
export function parseUpdateEvent(body: unknown): EventPatch {
  const seatField = typeof body === 'object' && body !== null ? SEAT_FIELDS.find((f) => f in body) : undefined;
  if (seatField !== undefined) {
    throw new ValidationError({
      code: 'SEATS_NOT_EDITABLE',
      title: 'Seats cannot be edited here',
      detail: `"${seatField}" can't be changed with PUT. To add seats, use POST /api/events/:id/add-seats.`,
      errors: [{ field: seatField, message: 'Use POST /api/events/:id/add-seats.' }],
    });
  }
  return parseRequest(updateEventSchema, body);
}

const includePast = z
  .enum(['true', 'false'], { error: 'Must be true or false.' })
  .optional()
  .transform((value) => value === 'true');

const paiseParam = z
  .string()
  .regex(/^\d+$/, 'Must be a whole number of paise, 0 or more.')
  .transform(Number)
  .optional();

/** GET /api/events (A#15). */
export const listQuerySchema = z.strictObject({ includePast });

/** GET /api/events/search (A#10). */
export const searchQuerySchema = z
  .strictObject({
    name: z.string().trim().min(1).optional(),
    venue: z.string().trim().min(1).optional(),
    category: eventFields.category.optional(),
    from: timestamp.optional(),
    to: timestamp.optional(),
    minPrice: paiseParam,
    maxPrice: paiseParam,
    includePast,
  })
  .superRefine((q, ctx) => {
    if (q.from && q.to && q.from > q.to) {
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'Must not be earlier than from.' });
    }
    if (q.minPrice !== undefined && q.maxPrice !== undefined && q.minPrice > q.maxPrice) {
      ctx.addIssue({ code: 'custom', path: ['maxPrice'], message: 'Must not be lower than minPrice.' });
    }
  })
  .transform(({ minPrice, maxPrice, ...rest }) => ({
    ...rest,
    ...(minPrice !== undefined && { minPricePaise: minPrice }),
    ...(maxPrice !== undefined && { maxPricePaise: maxPrice }),
  }));

/** Route parameter :id (A#30). */
export const eventIdSchema = z.strictObject({ id: z.uuid('Must be a valid event id.') });
