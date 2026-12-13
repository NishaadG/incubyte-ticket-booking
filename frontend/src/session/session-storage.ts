import type { AuthResult } from '../api/types';

/** The login token and user, kept in localStorage (A#21). */
export const SESSION_KEY = 'ticket-booking.session';

export type Session = AuthResult;

export function readSession(): Session | undefined {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : undefined;
    if (typeof parsed === 'object' && parsed !== null && 'token' in parsed && 'user' in parsed) {
      return parsed as Session;
    }
  } catch {
    // A corrupted value counts as no session.
  }
  return undefined;
}

export function writeSession(session: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
}
