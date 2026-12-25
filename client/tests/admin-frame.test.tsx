import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import { DASHBOARD_NAV } from "../src/features/admin/dashboard-nav";
import { ADMIN_WORDS } from "../src/i18n/admin-words";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";
import { isOverview, isPayments, QUIET_OVERVIEW, QUIET_PAYMENTS } from "./helpers/overview";

/**
 * The dashboard frame: its routes, its sidebar and its drawer.
 *
 * The frame is the one thing every later stage builds inside, so what is
 * pinned here is the contract those stages rely on — every section has an
 * address, the menu says where you are, and moving between sections changes
 * the page and nothing else.
 */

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

/** Enough of a student for the frame tests to render the child routes. */
const STUDENT = {
  id: "stu_123",
  name: "Sara Ali",
  email: "sara@example.com",
  emailConfirmed: true,
  access: "unpaid",
  flagged: false,
  joinedAt: "2026-12-01T09:00:00.000Z",
  lastActiveAt: null,
  suspendedAt: null,
  suspendReason: null,
  enrolment: null,
  payment: null,
  devices: [],
  deviceLimit: 2,
  cooldownUntil: null,
  activity: [],
  stats: { distinctDevices: 0, refusedAttempts: 0, days: 30 },
  course: null,
};

const COURSE = {
  id: "course_1",
  title: "AI Commercials",
  isPublished: true,
  moduleCount: 0,
  lessonCount: 0,
  previewCount: 0,
  modules: [],
};

const LESSON = {
  id: "les_9",
  title: "Your first prompt",
  description: null,
  isPreview: false,
  isPublished: false,
  durationSec: null,
  videoStatus: null,
  visibleToStudents: false,
  hiddenReason: "unpublished",
  moduleId: "mod_1",
  moduleTitle: "Foundations",
  lessonNumber: 1,
  moduleNumber: 1,
  modules: [{ id: "mod_1", title: "Foundations" }],
  files: [],
  studentsWithProgress: 0,
};

const signedIn = (url: string): Response => {
  if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
  // Overview and Payments both ask as soon as they appear, and this walk
  // opens every section in the sidebar.
  if (isOverview(url)) return json(200, QUIET_OVERVIEW);
  if (isPayments(url)) return json(200, QUIET_PAYMENTS);
  if (url.includes("/admin/course/lessons/")) return json(200, LESSON);
  if (url.includes("/admin/course")) return json(200, COURSE);
  if (url.includes("/admin/students/")) return json(200, STUDENT);
  if (url.includes("/admin/students")) {
    return json(200, {
      students: [],
      total: 0,
      page: 1,
      pageSize: 25,
      counts: { all: 0, enrolled: 0, unpaid: 0, suspended: 0, flagged: 0 },
    });
  }
  return json(200, OWNER);
};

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

/*
 * A data router, as `main.tsx` has it. Not MemoryRouter: the lesson page asks
 * before leaving with unsaved changes, and `useBlocker` exists only on a data
 * router — on any other it throws, which would make this test a test of the
 * harness rather than of the frame.
 */
function renderAdmin(entry: string) {
  const router = createMemoryRouter(
    [
      {
        path: "/admin/*",
        element: (
          <>
            <Here />
            <AdminApp />
          </>
        ),
      },
    ],
    { initialEntries: [entry] },
  );

  return render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
}

/** The sidebar, which is also what the drawer shows. */
const menu = () => screen.getAllByRole("navigation", { name: "Dashboard" })[0]!;

beforeEach(() => {
  resetAdminRefreshState();
  resetRefreshState();
  sessionStorage.clear();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("the dashboard's routes", () => {
  /**
   * Every address in the brief, each landing on its own page.
   *
   * A table rather than nine tests, because the thing being checked is the
   * same thing nine times, and a new section should be one row here.
   */
  const ROUTES: { at: string; heading: string }[] = [
    { at: "/admin", heading: "Overview" },
    { at: "/admin/students", heading: "Students" },
    { at: "/admin/students/stu_123", heading: "Sara Ali" },
    { at: "/admin/payments", heading: "Payments" },
    { at: "/admin/course", heading: "Course" },
    { at: "/admin/course/lessons/les_9", heading: "Your first prompt" },
    { at: "/admin/coupons", heading: "Coupons" },
    { at: "/admin/home-page", heading: "Home page" },
    { at: "/admin/settings", heading: "Settings" },
    { at: "/admin/account", heading: "Account" },
  ];

  for (const { at, heading } of ROUTES) {
    it(`opens ${at} directly, and shows ${heading}`, async () => {
      serve(signedIn);
      renderAdmin(at);

      await screen.findByRole("heading", { level: 1, name: heading });
      // Opening it by its address leaves it at that address.
      expect(path).toBe(at);
      // And it is inside the frame, not on a page of its own.
      expect(menu()).toBeInTheDocument();
    });
  }

  it("sends an address that is not a page back to Overview", async () => {
    serve(signedIn);
    renderAdmin("/admin/students/stu_1/invoices/old");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(path).toBe("/admin");
  });

  it("puts the page's name in the top bar and the browser tab", async () => {
    serve(signedIn);
    renderAdmin("/admin/coupons");

    await screen.findByRole("heading", { level: 1, name: "Coupons" });
    expect(document.title).toBe("Coupons — Mohamed Fayed");
  });

  it("offers a way back from a child page to its list", async () => {
    const user = userEvent.setup();
    serve(signedIn);
    renderAdmin("/admin/students/stu_123");

    await screen.findByRole("heading", { level: 1, name: "Sara Ali" });
    await user.click(screen.getByRole("link", { name: "All students" }));

    await screen.findByRole("heading", { level: 1, name: "Students" });
    expect(path).toBe("/admin/students");
  });
});

describe("the sidebar", () => {
  it("lists every section the nav list holds, in its order", async () => {
    serve(signedIn);
    renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });

    const labels = within(menu())
      .getAllByRole("link")
      .map((link) => link.textContent);
    // The list holds a key per entry, not a word: the sidebar reads the word
    // out of whichever dictionary the dashboard is being read in.
    expect(labels).toEqual(DASHBOARD_NAV.map((entry) => ADMIN_WORDS.en.nav.sectionNames[entry.name]));
  });

  it("marks the open section, and only that one", async () => {
    serve(signedIn);
    renderAdmin("/admin/payments");

    await screen.findByRole("heading", { level: 1, name: "Payments" });

    const current = within(menu())
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual(["Payments"]);
  });

  /**
   * The case `end` exists for. Without it every page under /admin would mark
   * Overview as well, because /admin is the start of all of them.
   */
  it("keeps Overview unmarked on every page but /admin", async () => {
    serve(signedIn);
    renderAdmin("/admin/course");

    await screen.findByRole("heading", { level: 1, name: "Course" });
    expect(within(menu()).getByRole("link", { name: "Overview" })).not.toHaveAttribute(
      "aria-current",
    );
  });

  it("keeps the section marked on a child page", async () => {
    serve(signedIn);
    renderAdmin("/admin/students/stu_123");

    await screen.findByRole("heading", { level: 1, name: "Sara Ali" });
    expect(within(menu()).getByRole("link", { name: "Students" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("changes the page and leaves the frame standing", async () => {
    const user = userEvent.setup();
    serve(signedIn);
    renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    const before = menu();

    await user.click(within(before).getByRole("link", { name: "Coupons" }));
    await screen.findByRole("heading", { level: 1, name: "Coupons" });

    // The same element, not a replacement: React kept the frame mounted and
    // swapped only what is inside the outlet.
    expect(menu()).toBe(before);
    expect(screen.queryByRole("heading", { level: 1, name: "Overview" })).toBeNull();
  });

  it("moves focus to the new page's heading", async () => {
    const user = userEvent.setup();
    serve(signedIn);
    renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await user.click(within(menu()).getByRole("link", { name: "Settings" }));

    const heading = await screen.findByRole("heading", { level: 1, name: "Settings" });
    await waitFor(() => expect(heading).toHaveFocus());
  });

  it("leaves focus alone on the page the owner opened directly", async () => {
    serve(signedIn);
    renderAdmin("/admin/settings");

    const heading = await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(heading).not.toHaveFocus();
  });
});

describe("the phone drawer", () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole("button", { name: "Open menu" }));
    return screen.findByRole("dialog", { name: "Dashboard menu" });
  };

  it("opens, and closes again on Escape, giving focus back to the button", async () => {
    const user = userEvent.setup();
    serve(signedIn);
    renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await open(user);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Dashboard menu" })).toBeNull());
    expect(screen.getByRole("button", { name: "Open menu" })).toHaveFocus();
  });

  it("closes when a section is chosen, and goes there", async () => {
    const user = userEvent.setup();
    serve(signedIn);
    renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    const drawer = await open(user);

    await user.click(within(drawer).getByRole("link", { name: "Home page" }));

    await screen.findByRole("heading", { level: 1, name: "Home page" });
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Dashboard menu" })).toBeNull());
    expect(path).toBe("/admin/home-page");
  });

  it("locks the page behind it while it is open", async () => {
    const user = userEvent.setup();
    serve(signedIn);
    renderAdmin("/admin");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await open(user);
    expect(document.body.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.body.style.overflow).not.toBe("hidden"));
  });
});

describe("coming back after a sign-in", () => {
  /**
   * The owner asked for a page, was sent to sign in, and must land back on
   * the page they asked for — not on Overview, which would make them find
   * their way again.
   */
  it("returns the owner to the page they asked for", async () => {
    const user = userEvent.setup();

    let live = false;
    serve((url) => {
      if (url.endsWith("/auth/login")) return json(200, { step: "code" });
      if (url.endsWith("/auth/verify")) {
        live = true;
        return json(200, { ok: true });
      }
      if (!live) return json(401, { error: { code: "UNAUTHENTICATED" } });
      return signedIn(url);
    });

    renderAdmin("/admin/coupons");

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });

    await user.type(screen.getByLabelText("Email"), "owner@example.com");
    await user.type(screen.getByLabelText("Password"), "quiet-harbour-73-lantern");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    await screen.findByRole("heading", { name: "Enter your code" });
    await user.type(screen.getByLabelText("6-digit code"), "481902");

    await screen.findByRole("heading", { level: 1, name: "Coupons" });
    expect(path).toBe("/admin/coupons");
  });

  it("ignores a next path that points off the dashboard", async () => {
    const user = userEvent.setup();

    let live = false;
    serve((url) => {
      if (url.endsWith("/auth/login")) return json(200, { step: "code" });
      if (url.endsWith("/auth/verify")) {
        live = true;
        return json(200, { ok: true });
      }
      if (!live) return json(401, { error: { code: "UNAUTHENTICATED" } });
      return signedIn(url);
    });

    // A path the guard would never have set, standing in for a crafted link.
    const router = createMemoryRouter(
      [
        {
          path: "/admin/*",
          element: (
            <>
              <Here />
              <AdminApp />
            </>
          ),
        },
      ],
      {
        initialEntries: [{ pathname: "/admin/login", state: { next: "https://evil.test/" } }],
      },
    );

    render(
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>,
    );

    await screen.findByRole("heading", { name: "Sign in to your dashboard" });

    await user.type(screen.getByLabelText("Email"), "owner@example.com");
    await user.type(screen.getByLabelText("Password"), "quiet-harbour-73-lantern");
    await user.click(screen.getByRole("button", { name: "Continue" }));

    await screen.findByRole("heading", { name: "Enter your code" });
    await user.type(screen.getByLabelText("6-digit code"), "481902");

    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(path).toBe("/admin");
  });
});
