/**
 * The one way this app talks to the API.
 *
 * Tokens never appear here. They live in httpOnly cookies the browser attaches
 * and JavaScript cannot read, which is the whole point: a script that manages
 * to run on this page still cannot walk off with a session. All this layer
 * does is send `credentials: "include"` so those cookies ride along, and turn
 * the server's error shape into something the forms can act on.
 */

/** One field-level complaint from the server's 422 body. */
export type ApiIssue = { path: string; message: string };

/**
 * A request that did not succeed.
 *
 * `status` 0 means the request never got an answer — offline, DNS, a cancelled
 * connection — as opposed to a server that answered with a refusal.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues: ApiIssue[] | undefined;
  /**
   * Whatever else the server put in the error body. A few refusals carry
   * something the page has to act on rather than only report — which devices
   * are signed in, when a cooldown lifts — and this is where they arrive.
   * Unvalidated on purpose: the one feature that reads a field checks its own
   * shape, so a server change cannot quietly produce `undefined` in the UI.
   */
  readonly details: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    issues?: ApiIssue[],
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.issues = issues;
    this.details = details;
  }

  /** True when the request never reached the server, or the server broke. */
  get isUnreachable(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

export const NETWORK_ERROR_CODE = "NETWORK_ERROR";

const API_ROOT = "/api";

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

/* -- signed-out notification --------------------------------------------- */

type Listener = () => void;
const signedOutListeners = new Set<Listener>();

/**
 * Called when the API concludes there is no usable session: a refresh that
 * failed, or a retry that was refused even with a fresh token. The auth
 * provider listens so state follows reality without every caller having to.
 */
export function onSignedOut(listener: Listener): () => void {
  signedOutListeners.add(listener);
  return () => signedOutListeners.delete(listener);
}

function announceSignedOut(): void {
  for (const listener of signedOutListeners) listener();
}

/* -- the refresh, exactly once at a time ---------------------------------- */

let inFlight: Promise<boolean> | null = null;

type LockManager = {
  request: (name: string, callback: () => Promise<boolean>) => Promise<boolean>;
};

function lockManager(): LockManager | null {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  return locks && typeof locks.request === "function" ? locks : null;
}

async function postRefresh(): Promise<boolean> {
  try {
    const response = await fetch(`${API_ROOT}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Refreshes the session, once.
 *
 * Within a tab, concurrent callers share one promise: three requests that all
 * hit 401 together must not fire three refreshes, because rotation would leave
 * two of them holding a retired token. Across tabs, a Web Lock does the same
 * job — without it, two tabs waking at once would race, which is exactly the
 * case the server's grace window forgives, so losing the lock is survivable
 * rather than fatal.
 */
function refreshSession(): Promise<boolean> {
  inFlight ??= (async () => {
    const locks = lockManager();
    return locks ? locks.request("auth-refresh", postRefresh) : postRefresh();
  })().finally(() => {
    inFlight = null;
  });

  return inFlight;
}

/** Test seam: forget any refresh still considered in flight. */
export function resetRefreshState(): void {
  inFlight = null;
}

/* -- requests -------------------------------------------------------------*/

export type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
};

type ErrorBody = {
  error?: { code?: unknown; message?: unknown; issues?: unknown } & Record<string, unknown>;
};

function issuesFrom(raw: unknown): ApiIssue[] | undefined {
  if (!Array.isArray(raw)) return undefined;

  const issues = raw.flatMap((item): ApiIssue[] => {
    if (typeof item !== "object" || item === null) return [];
    const { path, message } = item as { path?: unknown; message?: unknown };
    if (typeof path !== "string" || typeof message !== "string") return [];
    return [{ path, message }];
  });

  return issues.length > 0 ? issues : undefined;
}

async function errorFrom(response: Response): Promise<ApiError> {
  let body: ErrorBody | null = null;
  try {
    body = (await response.json()) as ErrorBody;
  } catch {
    /* an error page, an empty body, a proxy in the way */
  }

  const code = typeof body?.error?.code === "string" ? body.error.code : "UNKNOWN";
  // Kept for logs and tests only. Forms show their own wording; the server's
  // message is never put in front of a person.
  const message = typeof body?.error?.message === "string" ? body.error.message : response.statusText;

  // Everything the client does not already have a name for. A few refusals
  // carry a field the page has to act on, and this is how it gets there
  // without this layer needing to know which ones.
  const details = { ...body?.error };
  delete details["code"];
  delete details["message"];
  delete details["issues"];

  return new ApiError(response.status, code, message, issuesFrom(body?.error?.issues), details);
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const { method = "GET", body, signal } = options;

  const init: RequestInit = {
    method,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    ...(signal ? { signal } : {}),
  };

  return fetch(`${API_ROOT}${path}`, init);
}

async function parse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  if (!text) return undefined as T;

  return JSON.parse(text) as T;
}

/**
 * Sends a request and returns its JSON body, refreshing once if the session
 * has expired underneath it.
 *
 * A 401 on a normal call is not necessarily the end of a session: access
 * tokens last fifteen minutes and refresh tokens thirty days, so the usual
 * meaning is "the short-lived one lapsed". One refresh, one retry, and the
 * person never sees it. A second 401 is the real answer.
 */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response: Response;
  try {
    response = await send(path, options);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(0, NETWORK_ERROR_CODE, "The request could not be sent.");
  }

  if (response.status === 401 && !neverRefreshes(path)) {
    if (!(await refreshSession())) {
      announceSignedOut();
      throw await errorFrom(response);
    }

    try {
      response = await send(path, options);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ApiError(0, NETWORK_ERROR_CODE, "The request could not be sent.");
    }

    // Refused even with a fresh token: there is no session to salvage, and
    // this is deliberately the last attempt.
    if (response.status === 401) {
      announceSignedOut();
      throw await errorFrom(response);
    }
  }

  if (!response.ok) throw await errorFrom(response);

  return parse<T>(response);
}
