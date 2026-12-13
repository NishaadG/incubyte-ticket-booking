/**
 * Errors the business rules raise. Services throw these and know nothing about HTTP; the
 * central error handler maps each kind to its status code (ASSUMPTIONS #19, #28).
 */
export interface FieldIssue {
  field: string;
  message: string;
}

export interface DomainErrorDetails {
  code: string;
  title: string;
  detail?: string;
  errors?: FieldIssue[];
}

export type DomainErrorKind = 'validation' | 'unauthenticated' | 'forbidden' | 'not-found' | 'conflict';

export abstract class DomainError extends Error {
  abstract readonly kind: DomainErrorKind;
  readonly code: string;
  readonly title: string;
  readonly detail: string | undefined;
  readonly errors: FieldIssue[] | undefined;

  constructor({ code, title, detail, errors }: DomainErrorDetails) {
    super(detail ?? title);
    this.name = new.target.name;
    this.code = code;
    this.title = title;
    this.detail = detail;
    this.errors = errors;
  }
}

/** The request is wrong on its own (400). */
export class ValidationError extends DomainError {
  readonly kind = 'validation';
}

/** Not logged in, or the credentials or token are invalid (401). */
export class UnauthenticatedError extends DomainError {
  readonly kind = 'unauthenticated';
}

/** Logged in but not allowed (403). */
export class ForbiddenError extends DomainError {
  readonly kind = 'forbidden';
}

/** The thing doesn't exist, isn't yours, or is deleted (404). */
export class NotFoundError extends DomainError {
  readonly kind = 'not-found';
}

/** Valid on its own, but clashes with the current data (409). */
export class ConflictError extends DomainError {
  readonly kind = 'conflict';
}
