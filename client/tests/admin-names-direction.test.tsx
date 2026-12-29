import { render, screen, within } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import type { CourseOverview, LessonDetail } from "../src/features/admin/course.api";
import type { VideoState } from "../src/features/admin/video.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { AdminDocument } from "../src/routes/AdminDocument";
import { resetRefreshState } from "../src/lib/api";
import { ADMIN_LANG_STORAGE_KEY } from "../src/i18n/storage";

/**
 * Which way the dashboard's own sentences run, and where a name sits in them.
 *
 * Two faults the owner found on the live site, both from the same habit:
 * `dir="auto"` put on a block that holds one of his names.
 *
 *  - The course page's summary line read, in Arabic, "وحدات · 15 درس ·
 *    0 مجاني 6 · AI Commercials". `auto` takes the direction from the first
 *    strong character it finds, and that was the English course name, so our
 *    Arabic sentence was laid out left to right.
 *  - A module or lesson with an English name jumped to the far left of its
 *    card, away from its number, with the lesson count left alone on the
 *    right.
 *
 * The rule the dashboard follows: direction belongs to the page, and a name
 * is isolated inside it — with `isolate()` in a sentence, and with a `<bdi>`
 * where the name stands alone. `<bdi>` is inline, so it cannot move the line
 * it sits on, and it isolates, so "01-AI TOOLS" still reads forwards.
 *
 * jsdom has no layout, so these are assertions about the markup, which is
 * where the fault was. The positions themselves were measured in a real
 * browser; that run is in the report.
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

const NO_VIDEO: VideoState = {
  status: null,
  percent: null,
  preparingSeconds: null,
  originalName: null,
  durationSec: null,
  width: null,
  height: null,
  sizeBytes: null,
  variants: [],
  hasPoster: false,
  reason: null,
  playable: false,
  upload: null,
};

/** An English name on an Arabic page: the shape that showed the fault. */
const COURSE: CourseOverview = {
  id: "course_1",
  title: "AI Commercials",
  isPublished: true,
  moduleCount: 2,
  lessonCount: 3,
  previewCount: 0,
  modules: [
    {
      id: "mod_1",
      title: "01-AI TOOLS",
      description: null,
      position: 0,
      lessons: [
        {
          id: "les_a",
          title: "01-GETTING CLIENTS",
          position: 0,
          isPreview: false,
          isPublished: true,
          durationSec: 742,
          fileCount: 0,
          videoStatus: "READY",
          videoPercent: null,
          visibleToStudents: true,
        },
      ],
    },
    {
      id: "mod_2",
      title: "الوحدة الثانية",
      description: null,
      position: 1,
      lessons: [],
    },
  ],
};

const LESSON: LessonDetail = {
  id: "les_a",
  title: "01-GETTING CLIENTS",
  description: null,
  isPreview: false,
  isPublished: true,
  durationSec: 742,
  videoStatus: "READY",
  visibleToStudents: true,
  hiddenReason: null,
  moduleId: "mod_1",
  moduleTitle: "01-AI TOOLS",
  lessonNumber: 1,
  moduleNumber: 1,
  modules: [
    { id: "mod_1", title: "01-AI TOOLS" },
    { id: "mod_2", title: "الوحدة الثانية" },
  ],
  files: [],
  studentsWithProgress: 0,
};

function serve() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = urlOf(input);
      await Promise.resolve();
      if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
      if (/\/video$/u.test(url) && (init?.method ?? "GET") === "GET") return json(200, NO_VIDEO);
      if (/\/admin\/course\/lessons\//u.test(url)) return json(200, LESSON);
      if (url.includes("/admin/course")) return json(200, COURSE);
      return json(200, OWNER);
    }),
  );
}

/*
 * Mounted inside `AdminDocument`, which is where the dashboard's language
 * lives. Mounting `AdminApp` on its own gives the English fallback context
 * and never touches `<html dir>` — which would make every assertion here
 * about Arabic quietly meaningless.
 */
function renderAdmin(entry = "/admin/course") {
  const router = createMemoryRouter(
    [{ path: "/admin/*", element: <AdminApp /> }],
    { initialEntries: [entry] },
  );

  return render(
    <ThemeProvider>
      <AdminDocument>
        <RouterProvider router={router} />
      </AdminDocument>
    </ThemeProvider>,
  );
}

/** The two characters `isolate()` puts around a name. */
const FSI = "\u2068";

beforeEach(() => {
  resetAdminRefreshState();
  resetRefreshState();
  sessionStorage.clear();
  localStorage.clear();
  localStorage.setItem(ADMIN_LANG_STORAGE_KEY, "ar");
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
  localStorage.clear();
});

/* -- the sentence follows the page ----------------------------------------- */

describe("a sentence of ours with a name in it", () => {
  it("leaves the course page's summary line to the page's own direction", async () => {
    serve();
    renderAdmin();

    const summary = await screen.findByText((_, node) =>
      (node?.textContent ?? "").includes("AI Commercials") &&
      node?.tagName === "P",
    );

    // The name is isolated, which is what keeps the name itself in order…
    expect(summary.textContent).toContain(FSI);
    // …and the sentence around it has no direction of its own, so it takes
    // the page's. With `dir="auto"` the English name decided it instead.
    expect(summary).not.toHaveAttribute("dir");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("leaves the lesson page's 'where it lives' line to the page", async () => {
    serve();
    renderAdmin("/admin/course/lessons/les_a");

    const where = await screen.findByText(
      (_, node) => (node?.textContent ?? "").includes("01-AI TOOLS") && node?.tagName === "P",
    );

    expect(where.textContent).toContain(FSI);
    expect(where).not.toHaveAttribute("dir");
  });

  it("never puts dir=auto on a block that holds one of our sentences", async () => {
    serve();
    renderAdmin();
    // The course itself, not the page's own heading: the heading is there
    // before the request answers, and the names only arrive with it.
    await screen.findByRole("heading", { level: 2, name: "01-AI TOOLS" });

    /*
     * The fault in one assertion: an element that both decides its own
     * direction from its text and contains an isolated name is a sentence of
     * ours being laid out by his name. Nothing on the page may be both.
     */
    const confused = [...document.querySelectorAll("[dir='auto']")].filter(
      (node) => (node.textContent ?? "").includes(FSI),
    );

    expect(confused.map((node) => node.outerHTML)).toEqual([]);
  });
});

/* -- a name beside its number ---------------------------------------------- */

describe("a name standing on its own", () => {
  it("keeps a module's name in a bdi, not on the heading itself", async () => {
    serve();
    renderAdmin();

    const heading = await screen.findByRole("heading", { level: 2, name: "01-AI TOOLS" });

    // The heading is a block: a `dir` on it would move the whole line, which
    // is what sent the name to the far side of the card.
    expect(heading).not.toHaveAttribute("dir");

    const name = heading.querySelector("bdi");
    expect(name?.textContent).toBe("01-AI TOOLS");
    expect(name).toHaveAttribute("dir", "auto");
  });

  it("keeps a lesson's name in a bdi, inside the link", async () => {
    serve();
    renderAdmin();

    await screen.findByRole("heading", { level: 2, name: "01-AI TOOLS" });

    const row = document.querySelector("[data-lesson-row='les_a']");
    expect(row).not.toBeNull();

    const link = within(row as HTMLElement).getByRole("link", { name: "01-GETTING CLIENTS" });
    expect(link).not.toHaveAttribute("dir");

    const name = link.querySelector("bdi");
    expect(name?.textContent).toBe("01-GETTING CLIENTS");
    expect(name).toHaveAttribute("dir", "auto");
  });

  it("leaves an Arabic name in the same shape, so one rule covers both", async () => {
    serve();
    renderAdmin();

    const heading = await screen.findByRole("heading", { level: 2, name: "الوحدة الثانية" });

    expect(heading).not.toHaveAttribute("dir");
    expect(heading.querySelector("bdi")?.textContent).toBe("الوحدة الثانية");
  });
});
