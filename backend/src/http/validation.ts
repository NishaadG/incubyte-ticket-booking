import type { z } from 'zod';
import { ValidationError, type FieldIssue } from '../domain/errors.js';

/**
 * Parses a request body or query with a zod schema. On failure, throws one ValidationError
 * listing every problem by field (ASSUMPTIONS #19). Schemas are strict, so fields the
 * endpoint doesn't define are reported as well (ASSUMPTIONS #27).
 */
export function parseRequest<Schema extends z.ZodType>(schema: Schema, input: unknown): z.infer<Schema> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;

  throw new ValidationError({
    code: 'VALIDATION_FAILED',
    title: 'Validation failed',
    detail: 'The request contains invalid or missing fields.',
    errors: result.error.issues.flatMap(toFieldIssues),
  });
}

function toFieldIssues(issue: z.core.$ZodIssue): FieldIssue[] {
  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => ({ field: [...issue.path, key].join('.'), message: 'Not allowed.' }));
  }
  return [{ field: issue.path.length > 0 ? issue.path.join('.') : '(body)', message: issue.message }];
}
