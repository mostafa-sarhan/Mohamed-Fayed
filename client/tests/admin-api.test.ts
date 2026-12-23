import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminRequest,
  getAdminAccount,
  onAdminSignedOut,
  postAdminVerify,
  resetAdminRefreshState,
} from "../src/features/admin/admin.api";
import { ApiError } from "../src/lib/api";
import { apiRequest, resetRefreshState } from "../src/lib/api";

/** fetch takes a string, a URL or a Request; all three have to become a path. */
const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

function mockFetch(responder: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const paths: string[] = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    paths.push(urlOf(input));
    return responder(urlOf(input), init);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { paths, fetchMock };
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const refused = (code: string, status = 401): Response =>
  json(status, { error: { code, message: "No." } });

const ACCOUNT = {
  name: "Mohamed Fayed",
  email: "owner@example.com",
  passwordChangedAt: null,
  totpEnabledAt: null,
  recoveryCodesLeft: 10,
};

beforeEach(() => {
  resetAdminRefreshState();
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the owner's client", () => {
  it("talks to /api/admin and sends cookies", async () => {
    const { fetchMock, paths } = mockFetch(() => json(200, ACCOUNT));

    await expect(getAdminAccount()).resolves.toEqual(ACCOUNT);

    expect(paths).toEqual(["/api/admin/account"]);
    expect((fetchMock.mock.calls[0]?.[1] as RequestInit).credentials).toBe("include");
  });

  it("refreshes once and retries when the access token has lapsed", async () => {
    let served = 0;
    const { paths } = mockFetch((url) => {
      if (url === "/api/admin/auth/refresh") return json(200, { ok: true });
      served += 1;
      return served === 1 ? refused("UNAUTHENTICATED") : json(200, ACCOUNT);
    });

    await expect(getAdminAccount()).resolves.toEqual(ACCOUNT);

    expect(paths).toEqual([
      "/api/admin/account",
      "/api/admin/auth/refresh",
      "/api/admin/account",
    ]);
  });

  /**
   * The one that matters most. A wrong code and a lapsed token are the same
   * 401 on this API; retrying the first would spend a second of the five
   * attempts the account gets before it locks, without anyone asking for it.
   */
  it("never retries a wrong code", async () => {
    const { paths } = mockFetch(() => refused("INVALID_CODE"));

    await expect(adminRequest("/account/recovery-codes", { method: "POST" })).rejects.toMatchObject(
      { code: "INVALID_CODE" },
    );

    expect(paths).toEqual(["/api/admin/account/recovery-codes"]);
  });

  it("never retries a refused sign-in", async () => {
    const { paths } = mockFetch(() => refused("INVALID_CREDENTIALS"));

    await expect(postAdminVerify("123456")).rejects.toMatchObject({
      code: "INVALID_CREDENTIALS",
    });

    expect(paths).toEqual(["/api/admin/auth/verify"]);
  });

  it("never refreshes on a setup call", async () => {
    const { paths } = mockFetch(() => refused("UNAUTHENTICATED"));

    await expect(adminRequest("/setup/check", { method: "POST" })).rejects.toBeInstanceOf(ApiError);

    expect(paths).toEqual(["/api/admin/setup/check"]);
  });

  /**
   * The guard answers a browser that also holds a student session with 404,
   * so admin routes are not discoverable. For the owner on that same browser
   * a lapsed access token therefore reads as "no such page".
   */
  it("treats a 404 on a guarded route as a token worth refreshing", async () => {
    let served = 0;
    const { paths } = mockFetch((url) => {
      if (url === "/api/admin/auth/refresh") return json(200, { ok: true });
      served += 1;
      return served === 1 ? refused("NOT_FOUND", 404) : json(200, ACCOUNT);
    });

    await expect(getAdminAccount()).resolves.toEqual(ACCOUNT);
    expect(paths).toHaveLength(3);
    expect(paths[1]).toBe("/api/admin/auth/refresh");
  });

  /**
   * The other half of that: a 404 that survives a refresh is a 404.
   *
   * The two cases look identical on the wire and mean opposite things. A
   * device that was signed out somewhere else is gone, and saying "you have
   * been signed out" because one row is missing throws the owner off a page
   * they are still perfectly entitled to be on.
   */
  it("does not end the session when a 404 is a genuinely missing thing", async () => {
    const signedOut = vi.fn();
    const stop = onAdminSignedOut(signedOut);

    const { paths } = mockFetch((url) =>
      url === "/api/admin/auth/refresh" ? json(200, { ok: true }) : refused("NOT_FOUND", 404),
    );

    await expect(
      adminRequest("/account/sessions/gone", { method: "DELETE" }),
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });

    // It still tried the refresh — it cannot tell the two apart until then.
    expect(paths).toHaveLength(3);
    expect(signedOut).not.toHaveBeenCalled();
    stop();
  });

  it("gives up after one refresh and says the session has gone", async () => {
    const signedOut = vi.fn();
    const stop = onAdminSignedOut(signedOut);

    const { paths } = mockFetch((url) =>
      url === "/api/admin/auth/refresh" ? json(200, { ok: true }) : refused("UNAUTHENTICATED"),
    );

    await expect(getAdminAccount()).rejects.toMatchObject({ status: 401 });

    expect(paths).toHaveLength(3);
    expect(signedOut).toHaveBeenCalledTimes(1);
    stop();
  });

  it("says the session has gone when the refresh itself is refused", async () => {
    const signedOut = vi.fn();
    const stop = onAdminSignedOut(signedOut);

    mockFetch((url) =>
      url === "/api/admin/auth/refresh" ? refused("UNAUTHENTICATED") : refused("UNAUTHENTICATED"),
    );

    await expect(getAdminAccount()).rejects.toMatchObject({ status: 401 });

    expect(signedOut).toHaveBeenCalledTimes(1);
    stop();
  });

  it("refreshes once however many calls hit a lapsed token together", async () => {
    let refreshes = 0;
    const served = new Map<string, number>();

    mockFetch((url) => {
      if (url === "/api/admin/auth/refresh") {
        refreshes += 1;
        return json(200, { ok: true });
      }

      const seen = (served.get(url) ?? 0) + 1;
      served.set(url, seen);
      return seen === 1 ? refused("UNAUTHENTICATED") : json(200, { ok: true });
    });

    await Promise.all([
      adminRequest("/account"),
      adminRequest("/account/sessions"),
      adminRequest("/account/other"),
    ]);

    // Three 401s, one refresh: rotation would have retired the token under
    // the other two.
    expect(refreshes).toBe(1);
  });

  it("does not sign the owner out because the server was unreachable", async () => {
    const signedOut = vi.fn();
    const stop = onAdminSignedOut(signedOut);

    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );

    const error = await getAdminAccount().catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0 });
    expect((error as ApiError).isUnreachable).toBe(true);
    expect(signedOut).not.toHaveBeenCalled();
    stop();
  });

  it("does not sign the owner out because the server broke", async () => {
    const signedOut = vi.fn();
    const stop = onAdminSignedOut(signedOut);

    const { paths } = mockFetch(() => json(503, { error: { code: "UNAVAILABLE" } }));

    const error = await getAdminAccount().catch((thrown: unknown) => thrown);

    expect((error as ApiError).isUnreachable).toBe(true);
    // No refresh attempted either: a 503 says nothing about the session.
    expect(paths).toEqual(["/api/admin/account"]);
    expect(signedOut).not.toHaveBeenCalled();
    stop();
  });

  it("keeps the two sessions apart", async () => {
    const { paths } = mockFetch((url) =>
      url.endsWith("/refresh") ? json(200, { ok: true }) : refused("UNAUTHENTICATED"),
    );

    await expect(apiRequest("/auth/me")).rejects.toMatchObject({ status: 401 });

    // The student client refreshed at its own endpoint, not the owner's.
    expect(paths).toEqual(["/api/auth/me", "/api/auth/refresh", "/api/auth/me"]);
  });
});
