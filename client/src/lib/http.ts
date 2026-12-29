/**
 * The machinery behind every request this app makes.
 *
 * Tokens never appear here. They live in httpOnly cookies the browser attaches
 * and JavaScript cannot read, which is the whole point: a script that manages
 * to run on this page still cannot walk off with a session. All this layer
 * does is send `credentials: "include"` so those cookies ride along, and turn
 * the server's error shape into something the pages can act on.
 *
 * There are two clients built on it — the students' and the owner's — because
 * there are two sessions, with different cookies, different refresh endpoints
 * and different rules about when a refusal is worth retrying. What they share
 * is everything that is fiddly to get right: parsing the error body, refreshing
 * exactly once however many callers asked, and never refreshing twice across
 * tabs. See `lib/api.ts` and `features/admin/admin.api.ts`.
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

export type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  /**
   * Extra headers for this one request.
   *
   * Deliberately not a way to set `Accept` or `Content-Type`: those are
   * merged in after these, so a caller cannot change what this client sends
   * or how it reads the answer back. It is for the small, advisory kind —
   * the one that tells the server which language to write an email in.
   */
  headers?: Record<string, string>;
};

type Listener = () => void;

type ErrorBody = {
  error?: { code?: unknown; message?: unknown; issues?: unknown } & Record<string, unknown>;
};

type LockManager = {
  request: (name: string, callback: () => Promise<boolean>) => Promise<boolean>;
};

export type HttpClient = {
  /** Sends a request and returns its JSON body. */
  request: <T>(path: string, options?: RequestOptions) => Promise<T>;
  /** Called when this client concludes there is no usable session left. */
  onSignedOut: (listener: Listener) => () => void;
  /** Test seam: forget any refresh still considered in flight. */
  resetRefreshState: () => void;
};

export type ClientConfig = {
  /** Prefix every path is sent under, e.g. "/api" or "/api/admin". */
  root: string;
  /** The refresh endpoint, relative to `root`. */
  refreshPath: string;
  /** The Web Lock name. Two clients must never share one, or they serialise. */
  lockName: string;
  /**
   * Whether a refusal is worth one refresh and one retry.
   *
   * It is given the parsed error, not just the status, because the answer is
   * not always a matter of status alone: the owner's routes refuse a wrong
   * code with the same 401 they use for a lapsed token, and retrying that
   * would silently spend a second attempt against the five they get.
   */
  shouldRetry: (path: string, error: ApiError) => boolean;
  /**
   * Whether a refusal that survived a refresh means the session is over.
   *
   * Separate from `shouldRetry`, because the two questions only look like
   * one. "Worth another try" is deliberately generous — the owner's guard
   * answers a lapsed token with 404 as readily as 401, so both are retried.
   * "The session is over" has to be narrow: a 404 that comes back after a
   * successful refresh is a thing that is really missing, such as a device
   * signed out from somewhere else, and signing the owner out over it would
   * throw them off a page they are entitled to.
   */
  endsSession: (path: string, error: ApiError) => boolean;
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
  const message =
    typeof body?.error?.message === "string" ? body.error.message : response.statusText;

  // Everything the client does not already have a name for. A few refusals
  // carry a field the page has to act on, and this is how it gets there
  // without this layer needing to know which ones.
  const details = { ...body?.error };
  delete details["code"];
  delete details["message"];
  delete details["issues"];

  return new ApiError(response.status, code, message, issuesFrom(body?.error?.issues), details);
}

function lockManager(): LockManager | null {
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  return locks && typeof locks.request === "function" ? locks : null;
}

async function parse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  if (!text) return undefined as T;

  return JSON.parse(text) as T;
}

/**
 * Builds a client for one kind of session.
 *
 * Each call gets its own in-flight promise, its own listeners and its own lock
 * name, so the owner's session refreshing has nothing to do with a student's
 * and neither can be made to wait on the other.
 */
export function createHttpClient(config: ClientConfig): HttpClient {
  const { root, refreshPath, lockName, shouldRetry, endsSession } = config;

  const signedOutListeners = new Set<Listener>();
  let inFlight: Promise<boolean> | null = null;

  function announceSignedOut(): void {
    for (const listener of signedOutListeners) listener();
  }

  async function postRefresh(): Promise<boolean> {
    try {
      const response = await fetch(`${root}${refreshPath}`, {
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
      return locks ? locks.request(lockName, postRefresh) : postRefresh();
    })().finally(() => {
      inFlight = null;
    });

    return inFlight;
  }

  async function send(path: string, options: RequestOptions): Promise<Response> {
    const { method = "GET", body, signal, headers } = options;

    const init: RequestInit = {
      method,
      credentials: "include",
      headers: {
        // The caller's first, so the two below always win.
        ...headers,
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    };

    return fetch(`${root}${path}`, init);
  }

  async function sendOrThrow(path: string, options: RequestOptions): Promise<Response> {
    try {
      return await send(path, options);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") throw error;
      throw new ApiError(0, NETWORK_ERROR_CODE, "The request could not be sent.");
    }
  }

  /**
   * Sends a request and returns its JSON body, refreshing once if the session
   * has expired underneath it.
   *
   * A refusal that `shouldRetry` recognises is not necessarily the end of a
   * session: access tokens last fifteen minutes and refresh tokens thirty days,
   * so the usual meaning is "the short-lived one lapsed". One refresh, one
   * retry, and the person never sees it. A second refusal is the real answer.
   */
  async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    let response = await sendOrThrow(path, options);

    if (!response.ok) {
      const error = await errorFrom(response);

      if (shouldRetry(path, error)) {
        if (!(await refreshSession())) {
          announceSignedOut();
          throw error;
        }

        response = await sendOrThrow(path, options);

        // Refused even with a fresh token: this is deliberately the last
        // attempt either way, but only some refusals mean the session itself
        // has gone.
        if (!response.ok) {
          const second = await errorFrom(response);
          if (endsSession(path, second)) announceSignedOut();
          throw second;
        }
      } else {
        throw error;
      }
    }

    return parse<T>(response);
  }

  return {
    request,
    onSignedOut(listener) {
      signedOutListeners.add(listener);
      return () => signedOutListeners.delete(listener);
    },
    resetRefreshState() {
      inFlight = null;
    },
  };
}
