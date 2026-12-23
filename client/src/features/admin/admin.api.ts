/**
 * The owner's client, and every call the dashboard's door makes.
 *
 * A separate client from the students' rather than a second base path on it:
 * the two sessions have different cookies, different refresh endpoints and
 * different ideas about what a 401 means, and sharing one in-flight promise
 * between them would make a student's expired token wait on the owner's.
 * The machinery they do share is in `lib/http.ts`.
 */
import { createHttpClient, type RequestOptions } from "../../lib/http";

/**
 * Paths that must never be refreshed or retried.
 *
 * Setting a password and proving a code are not things a session makes
 * possible — they are the things that produce one — so a refusal from any of
 * them is the answer, not a stale token.
 */
const NO_REFRESH_PATHS = ["/setup/", "/auth/login", "/auth/verify", "/auth/refresh", "/auth/logout"];

function neverRefreshes(path: string): boolean {
  return NO_REFRESH_PATHS.some((p) => path === p || path.startsWith(p));
}

const client = createHttpClient({
  root: "/api/admin",
  refreshPath: "/auth/refresh",
  // Its own name. Two clients on one lock would take turns refreshing
  // sessions that have nothing to do with each other.
  lockName: "admin-auth-refresh",
  shouldRetry(path, error) {
    if (neverRefreshes(path)) return false;

    // Narrow on purpose. The owner's routes answer 401 for a lapsed token and
    // 401 for a wrong code, and only the first is worth another try: retrying
    // the second would quietly spend a second of the five attempts the account
    // allows before it locks.
    if (error.status === 401) return error.code === "UNAUTHENTICATED";

    // The guard answers 404 rather than 401 when the browser also holds a
    // student session, so that a signed-in student cannot discover which
    // admin routes exist. For the owner on a shared browser that means a
    // fifteen-minute-old access token reads as "no such page", and treating
    // it as one would sign them out every quarter of an hour.
    return error.status === 404 && error.code === "NOT_FOUND";
  },
});

/** Called when the owner's session turns out to be gone. */
export const onAdminSignedOut = client.onSignedOut;

/** Test seam: forget any refresh still considered in flight. */
export const resetAdminRefreshState = client.resetRefreshState;

export function adminRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return client.request<T>(path, options);
}

/* -- setup ---------------------------------------------------------------- */

export type SetupCheck = { ok: true; email: string; passwordSet: boolean };

/** What the server hands over once, to be shown and then forgotten. */
export type TotpEnrolment = {
  otpauthUrl: string;
  /** A PNG data URL, drawn on the server so no QR library ships to the page. */
  qrDataUrl: string;
  /** The base32 key, for an app that cannot scan. */
  secret: string;
};

export function postSetupCheck(token: string): Promise<SetupCheck> {
  return adminRequest<SetupCheck>("/setup/check", { method: "POST", body: { token } });
}

export function postSetupPassword(token: string, password: string): Promise<{ ok: true }> {
  return adminRequest<{ ok: true }>("/setup/password", {
    method: "POST",
    body: { token, password },
  });
}

export function postSetupTotpStart(token: string): Promise<TotpEnrolment> {
  return adminRequest<TotpEnrolment>("/setup/totp/start", { method: "POST", body: { token } });
}

export function postSetupTotpConfirm(
  token: string,
  code: string,
): Promise<{ ok: true; recoveryCodes: string[] }> {
  return adminRequest<{ ok: true; recoveryCodes: string[] }>("/setup/totp/confirm", {
    method: "POST",
    body: { token, code },
  });
}

/* -- sign in -------------------------------------------------------------- */

export function postAdminLogin(email: string, password: string): Promise<{ step: "code" }> {
  return adminRequest<{ step: "code" }>("/auth/login", {
    method: "POST",
    body: { email, password },
  });
}

export type AdminVerified = { ok: true; recoveryCodesLeft?: number };

/**
 * One field for both kinds of second factor.
 *
 * Six digits or `xxxx-xxxx`: the server decides which it is by shape. Two
 * fields would let the page choose which check it faces.
 */
export function postAdminVerify(code: string): Promise<AdminVerified> {
  return adminRequest<AdminVerified>("/auth/verify", { method: "POST", body: { code } });
}

export function postAdminLogout(): Promise<{ ok: true }> {
  return adminRequest<{ ok: true }>("/auth/logout", { method: "POST" });
}

/* -- the signed-in owner --------------------------------------------------- */

export type AdminAccount = {
  name: string;
  email: string;
  passwordChangedAt: string | null;
  totpEnabledAt: string | null;
  recoveryCodesLeft: number;
};

export function getAdminAccount(options: RequestOptions = {}): Promise<AdminAccount> {
  return adminRequest<AdminAccount>("/account", options);
}
