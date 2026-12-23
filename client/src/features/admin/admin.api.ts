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

  /**
   * Narrower than `shouldRetry`, and that gap is the point.
   *
   * A 404 is worth one refresh because it might be the guard talking; once a
   * fresh token has been through and the answer is still 404, it is not the
   * guard, it is a thing that is not there — a device already signed out from
   * another browser, a session id from a stale list. That is an ordinary
   * error for the page to show, not the end of the session.
   */
  endsSession(path, error) {
    if (neverRefreshes(path)) return false;
    return error.status === 401 && error.code === "UNAUTHENTICATED";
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

/* -- changing the locks ---------------------------------------------------- */

/**
 * Every one of these carries a code, and every one of them is a credential
 * change. The server counts five wrong codes across all of them together and
 * then locks the account and ends the session — which is why nothing here may
 * ever be retried automatically. `shouldRetry` above is what guarantees that.
 */

export function postChangePassword(input: {
  currentPassword: string;
  newPassword: string;
  code: string;
}): Promise<{ ok: true; revokedSessions: number }> {
  return adminRequest("/account/password", { method: "POST", body: input });
}

export function postNewRecoveryCodes(code: string): Promise<{ recoveryCodes: string[] }> {
  return adminRequest("/account/recovery-codes", { method: "POST", body: { code } });
}

export function postRotationStart(input: {
  password: string;
  code: string;
}): Promise<TotpEnrolment> {
  return adminRequest("/account/totp/start", { method: "POST", body: input });
}

export function postRotationConfirm(
  code: string,
): Promise<{ ok: true; revokedSessions: number }> {
  return adminRequest("/account/totp/confirm", { method: "POST", body: { code } });
}

/* -- where the owner is signed in ------------------------------------------ */

export type AdminDevice = {
  id: string;
  device: string;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
};

export function getAdminDevices(options: RequestOptions = {}): Promise<{
  sessions: AdminDevice[];
}> {
  return adminRequest("/account/sessions", options);
}

export function deleteAdminDevice(id: string): Promise<{ ok: true }> {
  return adminRequest(`/account/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function postRevokeOtherDevices(): Promise<{ ok: true; revokedSessions: number }> {
  return adminRequest("/account/sessions/revoke-others", { method: "POST" });
}
