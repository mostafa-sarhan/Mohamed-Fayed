import { render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter, matchRoutes, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { ADMIN_LANG_STORAGE_KEY, LANG_STORAGE_KEY } from "../src/i18n/storage";
import { resetRefreshState } from "../src/lib/api";
import { PAGES, PAGE_KEYS } from "../src/routes/paths";
import { routes } from "../src/router";

/**
 * Addresses, and the language in them.
 *
 * These mount the real route table from src/router — not a copy — because
 * half of what is being checked is how that table is wired: which addresses
 * exist in both languages, which redirect, and what survives the redirect.
 */

/** Every request the page made, so a token can be followed to the server. */
let sent: { url: string; body: string }[] = [];

/** Signed out, so the public pages render without waiting on a session. */
function mockSignedOut() {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      sent.push({ url, body: typeof init.body === "string" ? init.body : "" });
      return Promise.resolve(
        new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "no" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      );
    }),
  );
}

function openAt(entry: string) {
  const router = createMemoryRouter(routes, { initialEntries: [entry] });
  render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
  return router;
}

const where = (router: ReturnType<typeof createMemoryRouter>): string => {
  const { pathname, search, hash } = router.state.location;
  return `${pathname}${search}${hash}`;
};

beforeEach(() => {
  sent = [];
  mockSignedOut();
  localStorage.clear();
  resetRefreshState();
  document.documentElement.removeAttribute("dir");
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('"/" and the addresses with no language', () => {
  it("sends a first-time visitor to Arabic", async () => {
    const router = openAt("/");
    await waitFor(() => expect(where(router)).toBe("/ar"));
  });

  it("sends a returning visitor to the language they were reading", async () => {
    localStorage.setItem(LANG_STORAGE_KEY, "en");
    const router = openAt("/");
    await waitFor(() => expect(where(router)).toBe("/en"));
  });

  it("ignores a remembered value that is not a language", async () => {
    localStorage.setItem(LANG_STORAGE_KEY, "fr");
    const router = openAt("/");
    await waitFor(() => expect(where(router)).toBe("/ar"));
  });

  it.each([
    ["/login?next=%2Faccount", "/ar/login?next=%2Faccount"],
    ["/forgot-password?email=a%40b.com", "/ar/forgot-password?email=a%40b.com"],
    ["/register", "/ar/register"],
    ["/devices", "/ar/devices"],
    ["/account", "/ar/account"],
  ])("keeps the query when redirecting %s", async (from, to) => {
    const router = openAt(from);
    await waitFor(() => expect(where(router)).toBe(to));
  });

  /**
   * The links already in people's inboxes are a token in a query string, and
   * a redirect that dropped it would turn every one of them into a dead link.
   *
   * The address is not what these two assert, because both pages take the
   * token out of it the moment they have read it — that is deliberate, and
   * tested in email-pages. What is asserted here is the thing the redirect is
   * for: that the token survived it and reached the page that spends it.
   */
  it("carries a reset token through the redirect", async () => {
    const router = openAt("/reset-password?token=abc123");

    // The form, not the dead-link state: an address with no token gets that
    // one, so the form appearing is the token having arrived.
    expect(await screen.findByRole("heading", { name: "اختار كلمة سر جديدة" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/ar/reset-password");
  });

  it("carries a confirmation token through the redirect", async () => {
    openAt("/verify-email?token=xyz789");

    await waitFor(() => {
      const call = sent.find((request) => request.url.includes("/auth/verify-email"));
      expect(call?.body).toContain("xyz789");
    });
  });

  it("keeps the hash as well as the query", async () => {
    const router = openAt("/login?next=%2Faccount#form");
    await waitFor(() => expect(where(router)).toBe("/ar/login?next=%2Faccount#form"));
  });

  it("redirects an old address into the remembered language", async () => {
    localStorage.setItem(LANG_STORAGE_KEY, "en");
    const router = openAt("/forgot-password?email=keep%40me.com");
    await waitFor(() =>
      expect(where(router)).toBe("/en/forgot-password?email=keep%40me.com"),
    );
  });
});

describe("the addresses the account page used to have", () => {
  /**
   * The page is gone; the addresses are not.
   *
   * They were in the navbar, the footer, every `next=` in a sign-in link and
   * — the ones that cannot be changed — in people's inboxes and bookmarks.
   * A 404 for a bookmark somebody saved is the site telling them they
   * imagined it, so all three forms land on the join page instead.
   */
  it.each([["/account"], ["/ar/account"], ["/en/account"]])(
    "sends %s to the join page",
    async (from) => {
      const router = openAt(from);
      await waitFor(() => expect(where(router)).toMatch(/^\/(ar|en)\/join$/u));
    },
  );

  it("keeps the language the address asked for", async () => {
    const router = openAt("/en/account");
    await waitFor(() => expect(where(router)).toBe("/en/join"));
  });

  it("takes somebody who has the course to the course itself", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              id: "u1",
              name: null,
              email: "student@example.com",
              avatarUrl: null,
              role: "STUDENT",
              emailVerified: true,
              isEnrolled: true,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        ),
      ),
    );

    const router = openAt("/en/account");
    await waitFor(() => expect(where(router)).toBe("/en/learn"));
  });

  it("is not a page any more, so it is not in the page list", () => {
    expect(PAGE_KEYS).not.toContain("account");
    expect(Object.values(PAGES)).not.toContain("account");
  });
});

/**
 * The course page is gone too: what was in it is on the content page, and
 * paying for it is on the join page. A link says which of the two it meant.
 */
describe("the addresses the course page used to have", () => {
  it.each([
    ["/ar/course", "/ar/join"],
    ["/en/course#pay", "/en/join"],
    ["/ar/course#lessons", "/ar/content"],
    ["/en/course?lesson=l1", "/en/content"],
    ["/en/course?lesson=l1#lessons", "/en/content"],
    ["/course#lessons", "/ar/content"],
  ])("sends %s to %s", async (from, to) => {
    const router = openAt(from);
    await waitFor(() => expect(where(router)).toBe(to));
  });

  it("is not in the page list, so nothing can link to it", () => {
    expect(PAGE_KEYS).not.toContain("course");
  });
});

/**
 * These used to assert a quiet redirect to the home page. They do not any
 * more, and the behaviour they now describe is the point of the change: an
 * address that is not a page says so, at the address that was typed. Going
 * home instead looked exactly like the site working, and lost the only
 * evidence of what went wrong — a link with a typo, one that has rotted and
 * a page that was renamed are three different problems and the address bar
 * is what tells them apart.
 */
describe("an address that is not a page", () => {
  it("says so in the remembered language, at the address as typed", async () => {
    localStorage.setItem(LANG_STORAGE_KEY, "en");
    const router = openAt("/nothing-here");

    expect(await screen.findByRole("heading", { name: "This scene was cut." })).toBeInTheDocument();
    expect(where(router)).toBe("/nothing-here");
  });

  it("stays in the language it was asked for", async () => {
    const router = openAt("/en/nothing-here");

    expect(await screen.findByRole("heading", { name: "This scene was cut." })).toBeInTheDocument();
    expect(where(router)).toBe("/en/nothing-here");
  });

  it("treats a language it does not have as not a page", async () => {
    const router = openAt("/fr/login");

    expect(await screen.findByRole("heading", { name: "المشهد ده اتقص." })).toBeInTheDocument();
    expect(where(router)).toBe("/fr/login");
  });

  it("asks search engines to leave it out", async () => {
    openAt("/en/nothing-here");

    await waitFor(() =>
      expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe(
        "noindex",
      ),
    );
  });
});

describe("<html>", () => {
  it.each([
    ["/ar", "ar", "rtl", "site"],
    ["/en", "en", "ltr", "site"],
    ["/ar/login", "ar", "rtl", "site"],
    ["/en/login", "en", "ltr", "site"],
  ])("is marked %s as lang=%s dir=%s area=%s", async (entry, lang, dir, area) => {
    openAt(entry);
    await waitFor(() => {
      expect(document.documentElement.lang).toBe(lang);
      expect(document.documentElement.dir).toBe(dir);
      expect(document.documentElement.dataset["area"]).toBe(area);
    });
  });

  /*
   * The dashboard is Arabic unless its owner says otherwise.
   *
   * Its addresses carry no language — /admin/students is /admin/students in
   * both — so the choice lives in storage, and with nothing stored the
   * dashboard opens in the language the site itself opens in.
   */
  it("opens the dashboard in Arabic, right to left", async () => {
    openAt("/admin");
    await waitFor(() => {
      expect(document.documentElement.lang).toBe("ar");
      expect(document.documentElement.dir).toBe("rtl");
      expect(document.documentElement.dataset["area"]).toBe("admin");
    });
  });

  it("opens it in English once English has been chosen", async () => {
    window.localStorage.setItem(ADMIN_LANG_STORAGE_KEY, "en");

    openAt("/admin");
    await waitFor(() => {
      expect(document.documentElement.lang).toBe("en");
      expect(document.documentElement.dir).toBe("ltr");
      expect(document.documentElement.dataset["area"]).toBe("admin");
    });
  });
});

describe("when storage is blocked", () => {
  /**
   * Private mode, cookies refused, a sandboxed frame: reading or writing
   * localStorage throws rather than returning null. Nothing about the site
   * may depend on it working.
   */
  function blockStorage() {
    const boom = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(boom);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(boom);
  }

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("still opens, in the default language", async () => {
    blockStorage();
    const router = openAt("/");
    await waitFor(() => expect(where(router)).toBe("/ar"));
  });

  it("still redirects an old address, query and all", async () => {
    blockStorage();
    const router = openAt("/forgot-password?email=a%40b.com");
    await waitFor(() => expect(where(router)).toBe("/ar/forgot-password?email=a%40b.com"));
  });

  it("still serves a page in the language that was asked for", async () => {
    blockStorage();
    openAt("/en/login");
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
  });
});

describe("the two languages", () => {
  it.each(["", "/login", "/register", "/account", "/devices", "/forgot-password", "/reset-password", "/verify-email"])(
    "serves %s in both",
    async (page) => {
      for (const lang of ["ar", "en"] as const) {
        const router = openAt(`/${lang}${page}`);
        // Not redirected away: the address it was asked for is the address it
        // is on. The guards may still move /account, which is why only the
        // language prefix is asserted here.
        await waitFor(() => expect(router.state.location.pathname.startsWith(`/${lang}`)).toBe(true));
      }
    },
  );
});

/**
 * The dashboard, which has no language and must never be given one.
 *
 * This is here because of how the router ranks paths rather than any doubt
 * about the route: a static child of "/:lang" scores above the dashboard's
 * splat, so a page called "login" under a language is enough to make
 * "/admin/login" match as a language called "admin". The owner's own front
 * door is one of those addresses, so the failure is total and silent — the
 * dashboard simply becomes unreachable. Every /admin address that shares a
 * name with a public page is checked, generated from the same list the pages
 * are, so a page added later is covered without anyone remembering to.
 */
describe("the dashboard's addresses", () => {
  const adminPaths = [
    "/admin",
    "/admin/students",
    "/admin/students/abc123",
    "/admin/course/lessons/7",
    "/admin/home-page",
    ...PAGE_KEYS.filter((key) => PAGES[key] !== "").map((key) => `/admin/${PAGES[key]}`),
  ];

  it.each(adminPaths)("%s is routed to the dashboard, not to a language", (path) => {
    const matches = matchRoutes(routes, path);

    expect(matches, path).not.toBeNull();
    expect(matches!.map((m) => m.route.path), path).toContain("/admin/*");
    // The nested table inside the dashboard routes from here, so a deeper
    // match would send every one of its own pages to the wrong address.
    expect(matches![matches!.length - 1]!.pathnameBase, path).toBe("/admin");
  });

  it.each(adminPaths)("%s never reaches the language route", (path) => {
    const matches = matchRoutes(routes, path);

    for (const match of matches ?? []) {
      expect(match.route.path, path).not.toBe("/:lang");
      expect(match.params["lang"], path).toBeUndefined();
    }
  });

  it("still routes a language's own pages to that language", () => {
    for (const lang of ["ar", "en"]) {
      const home = matchRoutes(routes, `/${lang}`);
      expect(home![0]!.params["lang"]).toBe(lang);
      expect(home![home!.length - 1]!.pathnameBase).toBe(`/${lang}`);

      const login = matchRoutes(routes, `/${lang}/login`);
      expect(login![0]!.params["lang"]).toBe(lang);
      expect(login![login!.length - 1]!.pathnameBase).toBe(`/${lang}`);
    }
  });
});

describe("what the router says in the console", () => {
  /*
   * A language's own address used to make React Router warn.
   *
   * `/ar` is matched by an index route, because a splat child does not match
   * the empty remainder that address leaves. An index route's path has no
   * trailing `*`, so a nested route table inside one drew
   * "You rendered descendant <Routes> … but the parent route path has no
   * trailing '*'" on every single visit to the home page. The sibling splat
   * is what actually catches the deeper addresses, so the warning was wrong
   * about this table — and a console with a warning in it is a console
   * nobody reads.
   */
  for (const entry of ["/ar", "/en", "/ar/join", "/en/content", "/ar/nothing-here"]) {
    it(`says nothing at ${entry}`, async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

      const router = openAt(entry);
      await waitFor(() => {
        expect(where(router)).toBe(entry);
      });

      expect(warn.mock.calls.map((call) => String(call[0]))).toEqual([]);
    });
  }
});
