import type { CookieOptions, Response } from "express";
import { env } from "../../config/env.js";
import {
  ACCESS_TOKEN_TTL_MS,
  ADMIN_CHALLENGE_TTL_MS,
  ADMIN_SESSION_TTL_MS,
  DEVICE_CHALLENGE_TTL_MS,
  REFRESH_TOKEN_TTL_MS,
} from "./tokens.js";

export const ACCESS_COOKIE = "at";
export const REFRESH_COOKIE = "rt";
export const DEVICE_COOKIE = "did";
/** The short-lived proof that lets this browser resolve a device limit. */
export const DEVICE_CHALLENGE_COOKIE = "dc";

/**
 * The refresh cookie is scoped to the only routes that read it, so it is not
 * attached to every API call the site makes. One less thing on the wire.
 */
const REFRESH_COOKIE_PATH = "/api/auth";

/**
 * Narrower still: the challenge is only ever read by the device routes, so
 * it is not attached to a sign-in or a refresh.
 */
const DEVICE_CHALLENGE_PATH = "/api/auth/devices";

const DEVICE_COOKIE_TTL_MS = 365 * 24 * 60 * 60 * 1000;

/**
 * - **httpOnly** keeps the tokens out of reach of any script on the page, so
 *   an XSS bug cannot read them.
 * - **sameSite: lax** means another site's form post does not carry them,
 *   which is most of CSRF handled; the Origin check covers the rest.
 * - **secure** in production only, because localhost is plain http.
 */
function cookieDefaults(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
  };
}

export function setAccessCookie(res: Response, token: string): void {
  res.cookie(ACCESS_COOKIE, token, {
    ...cookieDefaults(),
    path: "/",
    maxAge: ACCESS_TOKEN_TTL_MS,
  });
}

export function setRefreshCookie(res: Response, token: string): void {
  res.cookie(REFRESH_COOKIE, token, {
    ...cookieDefaults(),
    path: REFRESH_COOKIE_PATH,
    maxAge: REFRESH_TOKEN_TTL_MS,
  });
}

export function setDeviceCookie(res: Response, deviceId: string): void {
  res.cookie(DEVICE_COOKIE, deviceId, {
    ...cookieDefaults(),
    path: "/",
    maxAge: DEVICE_COOKIE_TTL_MS,
  });
}

export function setDeviceChallengeCookie(res: Response, token: string): void {
  res.cookie(DEVICE_CHALLENGE_COOKIE, token, {
    ...cookieDefaults(),
    path: DEVICE_CHALLENGE_PATH,
    maxAge: DEVICE_CHALLENGE_TTL_MS,
  });
}

/** Once the limit is resolved the challenge has done its job. */
export function clearDeviceChallengeCookie(res: Response): void {
  res.clearCookie(DEVICE_CHALLENGE_COOKIE, { ...cookieDefaults(), path: DEVICE_CHALLENGE_PATH });
}

/**
 * Clears the two credentials and leaves the device cookie alone: it is an
 * identifier for this browser, not a way in, and keeping it means the device
 * list still recognises the machine at the next sign-in.
 *
 * The options have to match the ones the cookie was set with, or the browser
 * treats it as a different cookie and the old one survives.
 */
export function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE, { ...cookieDefaults(), path: "/" });
  res.clearCookie(REFRESH_COOKIE, { ...cookieDefaults(), path: REFRESH_COOKIE_PATH });
}

/** Reads a cookie that cookie-parser has already put on the request. */
export function readCookie(cookies: unknown, name: string): string | undefined {
  if (typeof cookies !== "object" || cookies === null) return undefined;
  const value = (cookies as Record<string, unknown>)[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/* -- the owner's side -----------------------------------------------------*/

/**
 * Different names from the student cookies, not the same names on different
 * paths.
 *
 * Paths do not isolate cookies: a browser happily holds two cookies called
 * `at` on different paths and sends both, in an order nothing specifies.
 * Separate names mean the owner can be signed in to the dashboard and signed
 * out of the site, in one browser, with neither able to be mistaken for the
 * other.
 */
export const ADMIN_ACCESS_COOKIE = "aat";
export const ADMIN_REFRESH_COOKIE = "art";
/** The proof that the password step passed, waiting on a code. */
export const ADMIN_CHALLENGE_COOKIE = "asc";

/** Nothing outside /api/admin has any business receiving these. */
const ADMIN_ACCESS_PATH = "/api/admin";
const ADMIN_AUTH_PATH = "/api/admin/auth";

/**
 * `sameSite: strict` here, where the student cookies use `lax`.
 *
 * Lax exists so a link from an email lands on a signed-in page; nothing links
 * into the dashboard from outside, so there is nothing to lose. What it buys
 * is that no cross-site navigation of any kind — not a link, not a redirect —
 * carries an admin credential.
 */
function adminCookieDefaults(): CookieOptions {
  return {
    httpOnly: true,
    sameSite: "strict",
    secure: env.NODE_ENV === "production",
  };
}

export function setAdminAccessCookie(res: Response, token: string): void {
  res.cookie(ADMIN_ACCESS_COOKIE, token, {
    ...adminCookieDefaults(),
    path: ADMIN_ACCESS_PATH,
    maxAge: ACCESS_TOKEN_TTL_MS,
  });
}

export function setAdminRefreshCookie(res: Response, token: string): void {
  res.cookie(ADMIN_REFRESH_COOKIE, token, {
    ...adminCookieDefaults(),
    path: ADMIN_AUTH_PATH,
    maxAge: ADMIN_SESSION_TTL_MS,
  });
}

export function setAdminChallengeCookie(res: Response, token: string): void {
  res.cookie(ADMIN_CHALLENGE_COOKIE, token, {
    ...adminCookieDefaults(),
    path: ADMIN_AUTH_PATH,
    maxAge: ADMIN_CHALLENGE_TTL_MS,
  });
}

export function clearAdminChallengeCookie(res: Response): void {
  res.clearCookie(ADMIN_CHALLENGE_COOKIE, { ...adminCookieDefaults(), path: ADMIN_AUTH_PATH });
}

export function clearAdminAuthCookies(res: Response): void {
  res.clearCookie(ADMIN_ACCESS_COOKIE, { ...adminCookieDefaults(), path: ADMIN_ACCESS_PATH });
  res.clearCookie(ADMIN_REFRESH_COOKIE, { ...adminCookieDefaults(), path: ADMIN_AUTH_PATH });
}
