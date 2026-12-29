import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, RouterProvider, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";
import { router } from "../src/router";
import { isOverview, QUIET_OVERVIEW } from "./helpers/overview";

const urlOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.href : input.url;

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const OWNER = {
  name: "Mohamed Fayed",
  email: "owner@example.com",
  passwordChangedAt: "2026-12-20T10:00:00.000Z",
  totpEnabledAt: "2026-12-20T10:05:00.000Z",
  recoveryCodesLeft: 10,
};

const DEVICES = {
  sessions: [
    {
      id: "s1",
      device: "Chrome on macOS",
      createdAt: "2026-12-21T09:00:00.000Z",
      lastSeenAt: new Date().toISOString(),
      isCurrent: true,
    },
  ],
};

/** The signed-in owner: the account, and the one device reading it. */
const signedIn = (url: string): Response =>
  url.endsWith("/account/sessions")
    ? json(200, DEVICES)
    : // `/admin` is the Overview page now, and it asks as soon as it appears.
      isOverview(url)
      ? json(200, QUIET_OVERVIEW)
      : json(200, OWNER);

function serve(handler: (url: string) => Response | Promise<Response>) {
  const paths: string[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      paths.push(urlOf(input));
      return handler(urlOf(input));
    }),
  );

  return paths;
}

let path = "";

function Here() {
  path = useLocation().pathname;
  return null;
}

function renderAdmin(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ThemeProvider>
        <Here />
        <Routes>
          <Route path="/admin/*" element={<AdminApp />} />
        </Routes>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetAdminRefreshState();
  resetRefreshState();
  sessionStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("the dashboard guard", () => {
  it("sends a signed-out visitor to the sign-in page", async () => {
    serve(() => json(401, { error: { code: "UNAUTHENTICATED" } }));
    renderAdmin("/admin");

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    expect(path).toBe("/admin/login");
  });

  it("lets the owner in, and lands on Overview", async () => {
    serve(signedIn);
    renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(path).toBe("/admin");
    // The sidebar is there, with the owner in its footer.
    expect(screen.getByRole("navigation", { name: "Dashboard" })).toBeInTheDocument();
  });

  /**
   * A browser that also holds a student session is answered 404, not 401, so
   * that a student cannot find out which admin routes exist. The page must
   * read that as "signed out", not as a broken link.
   */
  it("treats the student's 404 as signed out once the refresh fails too", async () => {
    const paths = serve((url) =>
      url.endsWith("/auth/refresh")
        ? json(401, { error: { code: "UNAUTHENTICATED" } })
        : json(404, { error: { code: "NOT_FOUND", message: "No route for GET /api/admin/account" } }),
    );

    renderAdmin("/admin");

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    // It tried the refresh first rather than giving up on the 404.
    expect(paths).toContain("/api/admin/auth/refresh");
  });

  it("stays signed in when the 404 was only a lapsed access token", async () => {
    let served = 0;
    serve((url) => {
      if (url.endsWith("/auth/refresh")) return json(200, { ok: true });
      served += 1;
      if (served === 1) return json(404, { error: { code: "NOT_FOUND", message: "No route." } });
      return isOverview(url) ? json(200, QUIET_OVERVIEW) : json(200, OWNER);
    });

    renderAdmin("/admin");
    await screen.findByRole("heading", { level: 1, name: "Overview" });
  });

  it("offers Try again rather than signing the owner out when the server is down", async () => {
    const user = userEvent.setup();

    let down = true;
    serve((url) => (down ? json(503, { error: { code: "UNAVAILABLE" } }) : signedIn(url)));

    renderAdmin("/admin");

    await screen.findByRole("heading", { name: "Can’t reach the server" });
    expect(screen.getByText(/haven’t been signed out/i)).toBeInTheDocument();
    // Still on the page it was asked for: nothing concluded, and in
    // particular nothing redirected to the sign-in page.
    expect(path).toBe("/admin");

    down = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { level: 1, name: "Overview" });
  });

  it("keeps a signed-in owner off the sign-in page", async () => {
    serve(signedIn);
    renderAdmin("/admin/login");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(path).toBe("/admin");
  });

  it("signs out and goes back to the sign-in page", async () => {
    const user = userEvent.setup();

    let live = true;
    const paths = serve((url) => {
      if (url.endsWith("/auth/logout")) {
        live = false;
        return json(200, { ok: true });
      }
      return live ? signedIn(url) : json(401, { error: { code: "UNAUTHENTICATED" } });
    });

    renderAdmin("/admin");
    await screen.findByRole("heading", { level: 1, name: "Overview" });

    await user.click(screen.getByRole("button", { name: "Sign out" }));

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });
    expect(paths).toContain("/api/admin/auth/logout");
  });

  it("sends an unknown admin path to the dashboard", async () => {
    serve(signedIn);
    renderAdmin("/admin/nowhere/at/all");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(path).toBe("/admin");
  });

  it("asks search engines to leave these pages out", async () => {
    serve(signedIn);
    const view = renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex");

    view.unmount();
    expect(document.querySelector('meta[name="robots"]')).toBeNull();
  });

  it("never asks the students' API who is signed in", async () => {
    const paths = serve(signedIn);
    renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });

    // /api/auth/me is the students' session. Nothing on the owner's pages has
    // any business asking for it, and `AuthProvider` is not mounted here.
    expect(paths.some((p) => p.startsWith("/api/auth/"))).toBe(false);
    expect(paths.every((p) => p.startsWith("/api/admin/"))).toBe(true);
  });
});

describe("the students' side, unchanged", () => {
  /**
   * `AuthProvider` moved out of main.tsx and into the student branch of the
   * router, so that it does not run on the owner's pages. This is the other
   * half of that change: it still has to run on the students'.
   */
  it("still asks who is signed in on a public page", async () => {
    const paths = serve(() =>
      json(200, {
        id: "u1",
        name: "Nadia",
        email: "n@example.com",
        avatarUrl: null,
        role: "STUDENT",
        emailVerified: true,
      }),
    );

    // The real router, so the provider is wherever the app actually puts it.
    await router.navigate("/");
    render(
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>,
    );

    await waitFor(() => expect(paths).toContain("/api/auth/me"));
  });

  it("reaches the dashboard through one dynamic import", () => {
    // The admin pages hang off a single splat route whose element is lazy,
    // which is what lets the bundler put them in a chunk of their own. A
    // static import anywhere in the student tree would quietly undo it.
    expect(router.routes.filter((route) => route.path?.startsWith("/admin"))).toHaveLength(1);
  });
});
