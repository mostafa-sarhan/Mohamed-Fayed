/**
 * The one way this app talks to the students' API.
 *
 * The machinery lives in `lib/http.ts`, which the owner's client uses too.
 * What is decided here is the part that is particular to a student session:
 * which paths it is sent to, and when a refusal is worth one more try.
 */
import { createHttpClient, type RequestOptions } from "./http";
import { mailLangHeader } from "./mail-language";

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

/**
 * Routes that are open to anybody, and so can never report on a session.
 *
 * The home page's own content, the price, the course page's contents and the
 * coupon quote are read by signed-out visitors and by students alike. A 401
 * from one of them cannot mean "your session ended" — there was no session in
 * the question — so treating it as one would sign a reader out because a
 * public route had a bad minute.
 *
 * `/checkout/quote` is in the list for a reason worth saying out loud: a
 * student may be signed in when they try a coupon, so a 401 there is the one
 * that looks most like a real expiry. It is not. The route answers everybody,
 * and signing a student out in the middle of applying a discount — the last
 * step before they pay — is the worst moment on the whole site to do it.
 *
 * It is not hypothetical: a proxy answering 401 for everything during a
 * deploy would otherwise log out every student who happened to be on the
 * site, and none of them would know why.
 *
 * `/checkout/waiting` is here for the same reason as the quote, one step
 * further on. The course page asks it on every load to find out whether this
 * person has already said they sent a transfer. It *does* need a session, and
 * answers 401 without one — but the question it answers is "is there anything
 * waiting", and "no session, so nothing" is a perfectly good answer to that.
 * Treating its 401 as an expiry would mean one unlucky request on the course
 * page could sign somebody out on their way to paying.
 */
const PUBLIC_PATHS = ["/site", "/offer", "/course", "/checkout/quote", "/checkout/waiting"];

function isPublic(path: string): boolean {
  return PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}?`));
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
  shouldRetry: (path, error) =>
    error.status === 401 && !neverRefreshes(path) && !isPublic(path),

  // The same rule again, and for the students it genuinely is the same
  // question: the only 401 their API gives is a missing access token, so a
  // 401 that outlives a refresh is a session that has ended.
  endsSession: (path, error) =>
    error.status === 401 && !neverRefreshes(path) && !isPublic(path),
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
 *
 * The language header is added here rather than at the three call sites that
 * need it, because it is a fact about the page and not about the call: see
 * ./mail-language.ts. It goes on those three paths and no others — the
 * server has no use for it anywhere else, and a header on every request is a
 * header nobody can reason about.
 */
export function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const lang = mailLangHeader(path);
  const headers = { ...options.headers, ...lang };

  return client.request<T>(
    path,
    Object.keys(headers).length === 0 ? options : { ...options, headers },
  );
}
