/**
 * Build-time settings (Vite VITE_* variables, set in Render for the live site; A#37).
 * They end up in the public JavaScript, so only public values belong here: never the admin
 * password.
 */
const env = import.meta.env as Record<string, string | undefined>;

/** The API's origin. Empty locally: the dev server proxies /api, so it's same-origin. */
export const API_BASE_URL = (env.VITE_API_URL ?? '').replace(/\/+$/, '');

/** The demo user's login. When both are set, the login page shows "Log in as demo user" (A#14). */
export const DEMO_LOGIN =
  env.VITE_DEMO_EMAIL && env.VITE_DEMO_PASSWORD
    ? { email: env.VITE_DEMO_EMAIL, password: env.VITE_DEMO_PASSWORD }
    : undefined;
