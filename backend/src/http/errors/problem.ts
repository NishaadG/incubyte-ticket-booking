/**
 * RFC 9457 "Problem Details" response body (ASSUMPTIONS #19).
 *
 * `type`, `title`, `status` and `detail` are the standard's fields. `code` (a fixed name
 * clients and tests check) and `errors` (per-field validation messages) are extensions
 * the standard allows.
 */
export interface FieldError {
  field: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail?: string;
  code: string;
  errors?: FieldError[];
}

export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

/**
 * Builds the problem `type` URI from its code, e.g. EVENT_CODE_TAKEN -> /problems/event-code-taken.
 * A relative URI reference, which RFC 9457 permits; see docs/OPEN-QUESTIONS.md about
 * switching to an absolute URI once the live domain exists.
 */
export function problemTypeFor(code: string): string {
  return `/problems/${code.toLowerCase().replaceAll('_', '-')}`;
}
