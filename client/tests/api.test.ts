import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, onSignedOut, resetRefreshState } from "../src/lib/api";
import { MAIL_LANG_HEADER } from "../src/lib/mail-language";

type Call = { url: string; method: string };

/** fetch takes a string, a URL or a Request; all three have to become a path. */
const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

/**
 * A fetch stand-in that answers from a queue per path, so a test can say "this
 * path 401s once, then succeeds" without caring about call order elsewhere.
 */
function mockFetch(responder: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Call[] = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = urlOf(input);
    calls.push({ url, method: init.method ?? "GET" });
    return responder(url, init);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const unauthorized = (): Response =>
  json(401, { error: { code: "UNAUTHENTICATED", message: "Sign in to continue." } });

beforeEach(() => {
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiRequest", () => {
  it("sends cookies and parses the body", async () => {
    const { fetchMock } = mockFetch(() => json(200, { id: "u1", name: "Nadia" }));

    const user = await apiRequest<{ id: string; name: string }>("/auth/me");

    expect(user).toEqual({ id: "u1", name: "Nadia" });
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    expect(init.credentials).toBe("include");
    expect(urlOf(fetchMock.mock.calls[0]![0])).toBe("/api/auth/me");
  });

  it("returns undefined for 204, rather than failing to parse nothing", async () => {
    mockFetch(() => new Response(null, { status: 204 }));
    await expect(apiRequest<void>("/auth/logout", { method: "POST" })).resolves.toBeUndefined();
  });

  it("turns an error body into a typed ApiError", async () => {
    mockFetch(() =>
      json(422, {
        error: {
          code: "VALIDATION_FAILED",
          message: "Some fields need attention.",
          issues: [{ path: "email", message: "Enter a valid email address." }],
        },
      }),
    );

    const error = await apiRequest("/auth/register", { method: "POST", body: {} }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 422,
      code: "VALIDATION_FAILED",
      issues: [{ path: "email", message: "Enter a valid email address." }],
    });
  });

  it("reports a request that never got an answer as status 0", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );

    const error = (await apiRequest("/auth/me").catch((e: unknown) => e)) as ApiError;

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(error.isUnreachable).toBe(true);
  });
});

describe("the refresh-once rule", () => {
  it("refreshes and retries a protected call that 401s", async () => {
    let meCalls = 0;
    const { calls } = mockFetch((url) => {
      if (url.endsWith("/auth/refresh")) return json(200, { id: "u1" });
      meCalls += 1;
      return meCalls === 1 ? unauthorized() : json(200, { id: "u1", name: "Nadia" });
    });

    await expect(apiRequest<{ id: string }>("/auth/me")).resolves.toEqual({ id: "u1", name: "Nadia" });

    expect(calls.map((c) => c.url)).toEqual(["/api/auth/me", "/api/auth/refresh", "/api/auth/me"]);
  });

  it("refreshes once for several concurrent 401s", async () => {
    const seen = new Map<string, number>();
    const { calls } = mockFetch(async (url) => {
      if (url.endsWith("/auth/refresh")) {
        // A real refresh is a round trip; yielding here is what lets the other
        // two requests arrive while it is still in flight.
        await new Promise((resolve) => setTimeout(resolve, 10));
        return json(200, { id: "u1" });
      }
      const n = (seen.get(url) ?? 0) + 1;
      seen.set(url, n);
      return n === 1 ? unauthorized() : json(200, { ok: url });
    });

    await Promise.all([
      apiRequest("/courses"),
      apiRequest("/lessons"),
      apiRequest("/progress"),
    ]);

    const refreshes = calls.filter((c) => c.url.endsWith("/auth/refresh"));
    expect(refreshes).toHaveLength(1);
    expect(refreshes[0]?.method).toBe("POST");
  });

  it("never refreshes for the auth endpoints themselves", async () => {
    for (const path of ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"]) {
      resetRefreshState();
      const { calls } = mockFetch(() => unauthorized());

      await expect(apiRequest(path, { method: "POST", body: {} })).rejects.toBeInstanceOf(ApiError);

      // Exactly the one call, and no refresh behind it: a wrong password is
      // not an expired session.
      expect(calls).toHaveLength(1);
      vi.unstubAllGlobals();
    }
  });

  it("retries once only, then gives up", async () => {
    const { calls } = mockFetch((url) =>
      url.endsWith("/auth/refresh") ? json(200, { id: "u1" }) : unauthorized(),
    );

    await expect(apiRequest("/auth/me")).rejects.toBeInstanceOf(ApiError);

    expect(calls.map((c) => c.url)).toEqual(["/api/auth/me", "/api/auth/refresh", "/api/auth/me"]);
  });

  it("signs the user out when the refresh fails", async () => {
    const signedOut = vi.fn();
    const stop = onSignedOut(signedOut);

    const { calls } = mockFetch((url) =>
      url.endsWith("/auth/refresh") ? unauthorized() : unauthorized(),
    );

    await expect(apiRequest("/auth/me")).rejects.toBeInstanceOf(ApiError);

    expect(signedOut).toHaveBeenCalledTimes(1);
    // No retry of the original: there was nothing to retry with.
    expect(calls.map((c) => c.url)).toEqual(["/api/auth/me", "/api/auth/refresh"]);
    stop();
  });

  it("signs the user out when even a fresh token is refused", async () => {
    const signedOut = vi.fn();
    const stop = onSignedOut(signedOut);

    mockFetch((url) => (url.endsWith("/auth/refresh") ? json(200, { id: "u1" }) : unauthorized()));

    await expect(apiRequest("/auth/me")).rejects.toBeInstanceOf(ApiError);

    expect(signedOut).toHaveBeenCalledTimes(1);
    stop();
  });

  it("does not refresh for a failure that is not a 401", async () => {
    const { calls } = mockFetch(() => json(403, { error: { code: "ORIGIN_NOT_ALLOWED" } }));

    await expect(apiRequest("/auth/me")).rejects.toMatchObject({ status: 403 });

    expect(calls).toHaveLength(1);
  });

  it("takes the cross-tab lock when the browser has one", async () => {
    const request = vi.fn((_name: string, callback: () => Promise<boolean>) => callback());
    vi.stubGlobal("navigator", { ...navigator, locks: { request } });

    let first = true;
    mockFetch((url) => {
      if (url.endsWith("/auth/refresh")) return json(200, { id: "u1" });
      if (first) {
        first = false;
        return unauthorized();
      }
      return json(200, { id: "u1" });
    });

    await apiRequest("/auth/me");

    expect(request).toHaveBeenCalledWith("auth-refresh", expect.any(Function));
  });
});

/*
 * The language header.
 *
 * Three requests on this site end in somebody's inbox, and nothing the
 * server has says which of the two languages the reader was in. The browser
 * says, in one header, on exactly those three — read off <html lang>, which
 * is the language of the page the button was pressed on.
 */
describe("the language header", () => {
  const headerOf = (fetchMock: { mock: { calls: unknown[][] } }): string | undefined => {
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
    return (init.headers as Record<string, string>)[MAIL_LANG_HEADER];
  };

  afterEach(() => {
    document.documentElement.lang = "";
  });

  for (const lang of ["ar", "en"]) {
    it(`sends the page's language on the three that lead to an email (${lang})`, async () => {
      document.documentElement.lang = lang;

      for (const path of ["/auth/register", "/auth/resend-verification", "/auth/forgot-password"]) {
        const { fetchMock } = mockFetch(() => json(200, { ok: true }));
        await apiRequest(path, { method: "POST", body: {} });
        expect(headerOf(fetchMock), path).toBe(lang);
        vi.unstubAllGlobals();
      }
    });
  }

  it("sends it on nothing else", async () => {
    document.documentElement.lang = "ar";

    for (const path of ["/auth/login", "/auth/me", "/site", "/auth/reset-password", "/offer"]) {
      const { fetchMock } = mockFetch(() => json(200, { ok: true }));
      await apiRequest(path, { method: "POST", body: {} });
      expect(headerOf(fetchMock), path).toBeUndefined();
      vi.unstubAllGlobals();
    }
  });

  /**
   * No header at all rather than a guess. The server reads an absent one as
   * Arabic, which is the same answer a guess would reach by a longer road.
   */
  it("says nothing when the page is in neither language", async () => {
    document.documentElement.lang = "fr";
    const { fetchMock } = mockFetch(() => json(200, { ok: true }));

    await apiRequest("/auth/register", { method: "POST", body: {} });

    expect(headerOf(fetchMock)).toBeUndefined();
  });

  /** And it can never be used to change how the client reads an answer. */
  it("cannot be talked into replacing Accept or Content-Type", async () => {
    const { fetchMock } = mockFetch(() => json(200, { ok: true }));

    await apiRequest("/auth/register", {
      method: "POST",
      body: {},
      headers: { Accept: "text/html", "Content-Type": "text/plain" },
    });

    const headers = (fetchMock.mock.calls[0]?.[1] as RequestInit).headers as Record<string, string>;
    expect(headers["Accept"]).toBe("application/json");
    expect(headers["Content-Type"]).toBe("application/json");
  });
});
