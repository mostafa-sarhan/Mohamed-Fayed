/**
 * The one way this app talks to the students' API.
 *
 * The machinery lives in `lib/http.ts`, which the owner's client uses too.
 * What is decided here is the part that is particular to a student session:
 * which paths it is sent to, and when a refusal is worth one more try.
 */
import { createHttpClient, type RequestOptions } from "./http";

// Re-exported so the rest of the app keeps importing these from one place.
// `ApiError` goes out as a value, not only a type: `instanceof ApiError` is
// how every caller tells a refusal from a bug.
export { ApiError, NETWORK_ERROR_CODE } from "./http";
export type { ApiIssue, RequestOptions } from "./http";

/**
 * Paths that must never trigger a token refresh.
 *
 * A 401 from the sign-in form means the password was wrong, not that a session
 * expired. Refreshing there would be pointless, and refreshing on /refresh
 * itself would recurse.
 */
const NO_REFRESH_PATHS = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"];

function neverRefreshes(path: string): boolean {
  return NO_REFRESH_PATHS.some((p) => path === p || path.startsWith(`${p}?`));
}

const client = createHttpClient({
  root: "/api",
  refreshPath: "/auth/refresh",
  lockName: "auth-refresh",
  /**
   * Any 401 anywhere else is worth one refresh.
   *
   * A student endpoint has only one reason to answer 401 — there is no usable
   * access token — so the status alone settles it. The owner's client cannot
   * be this broad; see the comment on its own rule.
   */
  shouldRetry: (path, error) => error.status === 401 && !neverRefreshes(path),

  // The same rule again, and for the students it genuinely is the same
  // question: the only 401 their API gives is a missing access token, so a
  // 401 that outlives a refresh is a session that has ended.
  endsSession: (path, error) => error.status === 401 && !neverRefreshes(path),
});

/**
 * Called when the API concludes there is no usable session: a refresh that
 * failed, or a retry that was refused even with a fresh token. The auth
 * provider listens so state follows reality without every caller having to.
 */
export const onSignedOut = client.onSignedOut;

/** Test seam: forget any refresh still considered in flight. */
export const resetRefreshState = client.resetRefreshState;

/**
 * Sends a request and returns its JSON body, refreshing once if the session
 * has expired underneath it.
 */
export function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  return client.request<T>(path, options);
}
