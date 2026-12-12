/**
 * The app's logging port. Code depends on this interface, so tests can pass a spy and
 * production can swap the implementation without touching callers.
 */
export interface Logger {
  error(message: string, context?: Record<string, unknown>): void;
}

/** Writes structured JSON lines to stderr, which hosting platforms collect as logs. */
export const consoleLogger: Logger = {
  error(message, context = {}) {
    console.error(JSON.stringify({ level: 'error', time: new Date().toISOString(), message, ...serialise(context) }));
  },
};

/** Error objects don't survive JSON.stringify (their fields aren't enumerable), so expand them. */
function serialise(context: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(context).map(([key, value]) =>
      value instanceof Error ? [key, { name: value.name, message: value.message, stack: value.stack }] : [key, value],
    ),
  );
}
