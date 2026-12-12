import { problemTypeFor, type FieldError, type ProblemDetails } from './problem.js';

export interface AppErrorOptions {
  status: number;
  code: string;
  title: string;
  detail?: string;
  errors?: FieldError[];
}

/**
 * An expected error the API reports to the client, such as a validation failure or a
 * conflict. Anything thrown that is not an AppError is treated as unexpected (500).
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail: string | undefined;
  readonly errors: FieldError[] | undefined;

  constructor({ status, code, title, detail, errors }: AppErrorOptions) {
    super(detail ?? title);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.title = title;
    this.detail = detail;
    this.errors = errors;
  }

  toProblem(): ProblemDetails {
    return {
      type: problemTypeFor(this.code),
      title: this.title,
      status: this.status,
      ...(this.detail !== undefined && { detail: this.detail }),
      code: this.code,
      ...(this.errors !== undefined && { errors: this.errors }),
    };
  }
}
