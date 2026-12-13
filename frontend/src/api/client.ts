/** A failed API call, from the server's RFC 9457 problem+json body (A#19). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly title: string;
  readonly detail: string | undefined;
  readonly errors: { field: string; message: string }[];

  constructor(
    status: number,
    code: string,
    title: string,
    detail: string | undefined,
    errors: { field: string; message: string }[] = [],
  ) {
    super(detail ?? title);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.title = title;
    this.detail = detail;
    this.errors = errors;
  }

  /** Field errors keyed by field name, for showing next to form inputs. */
  fieldErrors(): Record<string, string> {
    return Object.fromEntries(this.errors.map((e) => [e.field, e.message]));
  }
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface ApiClientOptions {
  /** The API's origin, e.g. https://ticket-booking-api.onrender.com; empty for same-origin. */
  baseUrl: string;
  getToken: () => string | undefined;
  /** Called on a 401 for a logged-in request: the token is expired or invalid (A#21). */
  onUnauthorized: () => void;
}

export interface ApiClient {
  request<T = unknown>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
}

/** 401s from these mean "wrong email or password", not "your session ended". */
const CREDENTIAL_PATHS = ['/auth/login', '/auth/register'];

export function createApiClient({ baseUrl, getToken, onUnauthorized }: ApiClientOptions): ApiClient {
  return {
    async request<T>(method: HttpMethod, path: string, body?: unknown): Promise<T> {
      const token = getToken();
      let response: Response;
      try {
        response = await fetch(`${baseUrl}/api${path}`, {
          method,
          headers: {
            Accept: 'application/json',
            ...(body !== undefined && { 'Content-Type': 'application/json' }),
            ...(token !== undefined && { Authorization: `Bearer ${token}` }),
          },
          ...(body !== undefined && { body: JSON.stringify(body) }),
        });
      } catch {
        throw new ApiError(0, 'NETWORK_ERROR', 'Network error', "Couldn't reach the server. Check your connection.");
      }

      if (response.status === 204) return undefined as T;
      const payload: unknown = await response.json().catch(() => undefined);
      if (response.ok) return payload as T;

      if (response.status === 401 && !CREDENTIAL_PATHS.includes(path)) onUnauthorized();
      throw toApiError(response.status, payload);
    },
  };
}

function toApiError(status: number, payload: unknown): ApiError {
  const problem = (typeof payload === 'object' && payload !== null ? payload : {}) as {
    code?: string;
    title?: string;
    detail?: string;
    errors?: { field: string; message: string }[];
  };
  return new ApiError(
    status,
    problem.code ?? 'UNKNOWN_ERROR',
    problem.title ?? 'Something went wrong',
    problem.detail,
    problem.errors,
  );
}
