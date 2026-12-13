import { STATUS_CODES } from 'node:http';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { DomainError, type DomainErrorKind } from '../../domain/errors.js';
import type { Logger } from '../../logging/logger.js';
import { AppError } from './app-error.js';
import { PROBLEM_CONTENT_TYPE, type ProblemDetails } from './problem.js';

/** Catch-all registered after every route, so unknown routes get problem+json instead of Express's HTML page. */
export const routeNotFound: RequestHandler = (req, _res, next) => {
  next(
    new AppError({
      status: 404,
      code: 'ROUTE_NOT_FOUND',
      title: 'Route not found',
      detail: `No route matches ${req.method} ${req.path}.`,
    }),
  );
};

/**
 * The single place every error turns into a response (ASSUMPTIONS #19).
 * Expected errors become their problem. Anything unexpected is logged in full on the
 * server and answered with a generic 500 that reveals nothing.
 */
export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, _next) => {
    const appError = toAppError(error);
    if (appError) {
      sendProblem(res, appError.toProblem());
      return;
    }

    logger.error('Unhandled error', { error, method: req.method, path: req.originalUrl });
    sendProblem(res, new AppError({ status: 500, code: 'INTERNAL_ERROR', title: 'Internal server error' }).toProblem());
  };
}

/** HTTP status for each kind of business-rule error (ASSUMPTIONS #19, #28). */
const STATUS_BY_KIND: Record<DomainErrorKind, number> = {
  validation: 400,
  unauthenticated: 401,
  forbidden: 403,
  'not-found': 404,
  conflict: 409,
};

/** Maps domain errors and errors raised by Express's JSON body parser to problems; others aren't expected errors. */
function toAppError(error: unknown): AppError | undefined {
  if (error instanceof AppError) return error;
  if (error instanceof DomainError) {
    return new AppError({
      status: STATUS_BY_KIND[error.kind],
      code: error.code,
      title: error.title,
      ...(error.detail !== undefined && { detail: error.detail }),
      ...(error.errors !== undefined && { errors: error.errors }),
    });
  }

  switch (bodyParserErrorType(error)) {
    case 'entity.parse.failed':
      return new AppError({
        status: 400,
        code: 'MALFORMED_JSON',
        title: 'Malformed JSON',
        detail: 'The request body is not valid JSON.',
      });
    case 'entity.too.large':
      return new AppError({
        status: 413,
        code: 'PAYLOAD_TOO_LARGE',
        title: 'Payload too large',
        detail: 'The request body is larger than the allowed limit.',
      });
    default:
      return clientHttpError(error);
  }
}

function bodyParserErrorType(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'type' in error && typeof error.type === 'string') {
    return error.type;
  }
  return undefined;
}

/**
 * Any other 4xx error Express or its body parser raises (e.g. 415 for an unsupported
 * charset) is the client's mistake: keep its status rather than reporting a 500.
 */
function clientHttpError(error: unknown): AppError | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error) || typeof error.status !== 'number') {
    return undefined;
  }
  const { status } = error;
  if (status < 400 || status > 499) return undefined;

  const title = STATUS_CODES[status] ?? 'Bad request';
  return new AppError({ status, code: title.toUpperCase().replaceAll(/[^A-Z0-9]+/g, '_'), title });
}

function sendProblem(res: Parameters<ErrorRequestHandler>[2], problem: ProblemDetails): void {
  res.status(problem.status).type(PROBLEM_CONTENT_TYPE).json(problem);
}
