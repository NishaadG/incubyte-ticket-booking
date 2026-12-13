import { z } from 'zod';

/** POST /api/events/:id/book: a whole number of tickets, at least 1 (brief; A#12, A#27). */
export const bookTicketsSchema = z.strictObject({
  tickets: z
    .number({ error: 'Tickets must be a whole number, at least 1.' })
    .int('Tickets must be a whole number.')
    .min(1, 'Book at least 1 ticket.'),
});
