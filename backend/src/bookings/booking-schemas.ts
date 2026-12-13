import { z } from 'zod';

/** POST /api/events/:id/add-seats: a whole number from 1 to 10,000 per request (A#7). */
export const addSeatsSchema = z.strictObject({
  seats: z
    .number({ error: 'Seats must be a whole number from 1 to 10,000.' })
    .int('Seats must be a whole number.')
    .min(1, 'Add at least 1 seat.')
    .max(10_000, 'Add at most 10,000 seats per request.'),
});

/** Route parameter :id for bookings (A#20). */
export const bookingIdSchema = z.strictObject({ id: z.uuid('Must be a valid booking id.') });

/** POST /api/events/:id/book: a whole number of tickets, at least 1 (brief; A#12, A#27). */
export const bookTicketsSchema = z.strictObject({
  tickets: z
    .number({ error: 'Tickets must be a whole number, at least 1.' })
    .int('Tickets must be a whole number.')
    .min(1, 'Book at least 1 ticket.'),
});
