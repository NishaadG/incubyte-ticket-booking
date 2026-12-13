import { z } from 'zod';

/** Register fields (ASSUMPTIONS #1, #2). Strict: any other field, such as `role`, is rejected (#27). */
export const registerSchema = z.strictObject({
  name: z
    .string({ error: 'Name is required.' })
    .trim()
    .min(1, 'Name is required.')
    .max(100, 'Name must be at most 100 characters.'),
  email: z.string({ error: 'Email is required.' }).trim().toLowerCase().pipe(z.email('Enter a valid email address.')),
  password: z
    .string({ error: 'Password is required.' })
    .min(8, 'Password must be at least 8 characters.')
    .max(128, 'Password must be at most 128 characters.'),
});

/** Login only checks that both fields are present; wrong values get the generic 401 (#1). */
export const loginSchema = z.strictObject({
  email: z.string({ error: 'Email is required.' }).trim().min(1, 'Email is required.'),
  password: z.string({ error: 'Password is required.' }).min(1, 'Password is required.'),
});
