/**
 * Environment flags, read in one place.
 *
 * The values are resolved by vite.config.ts and inlined at build time, so they
 * are constants: changing .env needs the dev server restarted or the build
 * repeated. Nothing else in src/ should read import.meta.env.
 */

/** Set from VITE_COMING_SOON. See the comingSoon() rule in vite.config.ts:
 *  production serves the holding page unless the variable is explicitly
 *  "false"; development serves the site unless it is "true". */
declare const __COMING_SOON__: boolean;

/** True when every route should serve the holding page. */
export const COMING_SOON: boolean = __COMING_SOON__;

/** Vite's own mode flag: false in any production build, so dev-only routes are
 *  dropped from the bundle rather than shipped. */
export const IS_DEV: boolean = import.meta.env.DEV;

/**
 * The Google OAuth client ID the sign-in button is issued against.
 *
 * Public by design — it identifies the app rather than authenticating it, and
 * this flow has no client secret. It must match the server's GOOGLE_CLIENT_ID
 * or every token the button mints is rejected.
 *
 * Null when unset, which is a supported state: the Google button and its
 * divider are left out and the email form carries on alone.
 */
export const GOOGLE_CLIENT_ID: string | null =
  import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim() || null;
