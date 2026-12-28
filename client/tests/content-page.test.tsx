import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { OfferProvider } from "../src/features/offer/OfferProvider";
import { ContentPage } from "../src/pages/ContentPage";
import { ar } from "../src/i18n/ar";
import { en } from "../src/i18n/en";
import type { Lang } from "../src/i18n/lang";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";
import { isOfferRequest, LAUNCH_OFFER, offerResponse } from "./helpers/offer";
import { OUTLINE, SETTINGS } from "./helpers/course";

/**
 * The full content page: every module, every lesson, and what each row says.
 *
 * What is checked here rather than in `content-rows.test.ts`: the words, the
 * two languages, and the three states the page can be in — waiting, nothing
 * to list, and a course. The marks and the destinations are arithmetic and
 * are tested there.
 *
 * The rule the whole page rests on is checked here too, from the outside: it
 * asks the server for the outline and nothing else. No film, no playlist, no
 * lesson. Every address it requests is in `asked`, and one test reads it.
 */

const VISITOR = null;

const STUDENT = {
  id: "u1",
  name: null,
  email: "student@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: true,
  isEnrolled: false,
};

const ENROLLED = { ...STUDENT, isEnrolled: true };

/** The student's own course, with one lesson finished. */
const MY_COURSE = {
  course: OUTLINE.course,
  modules: OUTLINE.modules.map((module) => ({
    id: module.id,
    title: module.title,
    description: module.description,
    lessons: module.lessons.map((lesson) => ({
      id: lesson.id,
      title: lesson.title,
      durationSec: lesson.durationSec,
      lastPositionSec: 0,
      isCompleted: lesson.id === "l1",
    })),
  })),
  progressPercent: 20,
  lessonsTotal: 5,
  lessonsCompleted: 1,
  resumeLessonId: "l2",
};

/** Every address the page asked for, in order. */
let asked: string[] = [];

type Server = {
  user?: typeof STUDENT | null;
  outline?: unknown;
  outlineStatus?: number;
  /** Leaves the outline request hanging, so the page stays in its wait. */
  hang?: boolean;
  offer?: typeof LAUNCH_OFFER;
};

function mockApi({
  user = VISITOR,
  outline = OUTLINE,
  outlineStatus = 200,
  hang = false,
  offer = LAUNCH_OFFER,
}: Server) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      asked.push(url);

      if (isOfferRequest(input)) return Promise.resolve(offerResponse(offer));

      const json = (body: unknown, status = 200) =>
        Promise.resolve(
          new Response(JSON.stringify(body), {
            status,
            headers: { "Content-Type": "application/json" },
          }),
        );

      if (url.includes("/api/site")) return json({ home: {}, settings: SETTINGS });

      // The student's own course first: "/api/learn/course" also ends in
      // "/course", and matching the public outline on that would hand the
      // student the visitor's outline — which has no ticks in it.
      if (url.includes("/learn/course")) {
        return user?.isEnrolled === true
          ? json(MY_COURSE)
          : json({ error: { code: "NOT_ENROLLED", message: "no" } }, 403);
      }

      if (/\/course(\?|$)/.test(url)) {
        if (hang) return new Promise<Response>(() => undefined);
        return outlineStatus === 200
          ? json(outline)
          : json({ error: { code: "NOT_FOUND", message: "no" } }, outlineStatus);
      }

      if (url.includes("/auth/me")) {
        return user === null
          ? json({ error: { code: "UNAUTHENTICATED", message: "no" } }, 401)
          : json(user);
      }

      return json({ error: { code: "UNAUTHENTICATED", message: "no" } }, 401);
    }),
  );
}

function show(lang: Lang = "en", hash = "") {
  return render(
    <MemoryRouter initialEntries={[`/${lang}/content${hash}`]}>
      <WithLanguage lang={lang}>
        <AuthProvider>
          <OfferProvider>
            <ContentPage />
          </OfferProvider>
        </AuthProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  asked = [];
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a visitor", () => {
  it("sees every module and every lesson, named as the owner typed them", async () => {
    mockApi({});
    show();

    expect(await screen.findByRole("heading", { name: en.content.heading, level: 1 })).toBeInTheDocument();

    /*
     * Waited for, not asserted straight away.
     *
     * The level-one heading above is static page text and is there on the
     * first paint; the modules come from a second request. Reading them
     * synchronously after the heading was a race that this test lost under a
     * loaded machine roughly one run in twenty.
     */
    const [first, ...rest] = OUTLINE.modules;
    expect(
      await screen.findByRole("heading", { name: new RegExp(first!.title), level: 2 }),
    ).toBeInTheDocument();
    for (const module of rest) {
      expect(screen.getByRole("heading", { name: new RegExp(module.title), level: 2 })).toBeInTheDocument();
    }
    for (const module of OUTLINE.modules) {
      for (const lesson of module.lessons) {
        // A closed drawer still holds its lessons; it is only shut.
        expect(
          screen.getByRole(lesson.isFree ? "button" : "link", {
            name: new RegExp(lesson.title),
            hidden: true,
          }),
        ).toBeInTheDocument();
      }
    }
  });

  it("counts the modules, the lessons and the length under the heading", async () => {
    mockApi({});
    show();

    // 2 modules, 5 lessons, 2747 seconds — 46 minutes to the nearest minute.
    expect(await screen.findByText("2 modules, 5 lessons, 46 minutes")).toBeInTheDocument();
  });

  it("says a free lesson is free, and says a locked one opens with the course", async () => {
    mockApi({});
    show();

    const free = await screen.findByRole("button", { name: /What you will make/ });
    expect(free).toHaveAccessibleName(`1. What you will make, ${en.content.marks.free}`);

    const locked = screen.getByRole("link", { name: /The brief/ });
    expect(locked).toHaveAccessibleName(`3. The brief, ${en.content.marks.locked}`);
  });

  it("is offered the course at the end", async () => {
    mockApi({});
    show();

    expect(
      await screen.findByRole("heading", { name: en.content.end.heading }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: en.content.end.join })).toHaveAttribute(
      "href",
      "/en/join",
    );
  });

  it("asks the server for the outline and for no film at all", async () => {
    mockApi({});
    show();
    await screen.findByRole("heading", { name: en.content.heading, level: 1 });

    expect(asked.some((url) => url.includes("/course"))).toBe(true);
    for (const url of asked) {
      expect(url).not.toMatch(/playlist|\.m3u8|\.mp4|\/learn\/lessons|media/);
    }
  });
});

describe("somebody signed in who has not bought it", () => {
  it("sees the same locks as a visitor, and no request for his course", async () => {
    mockApi({ user: STUDENT });
    show();

    const locked = await screen.findByRole("link", { name: /The brief/ });
    expect(locked).toHaveAccessibleName(`3. The brief, ${en.content.marks.locked}`);
    // He has not bought it, so the page never asks for a course he has not got.
    expect(asked.some((url) => url.includes("/learn/course"))).toBe(false);
  });
});

describe("a student who has the course", () => {
  it("sees no locks, a tick on what he finished, and rows into the course", async () => {
    mockApi({ user: ENROLLED });
    show();

    const finished = await screen.findByRole("link", { name: /What you will make/ });
    await waitFor(() => {
      expect(finished).toHaveAccessibleName(`1. What you will make, ${en.content.marks.done}`);
    });

    const brief = screen.getByRole("link", { name: /The brief/ });
    expect(brief).toHaveAccessibleName(`3. The brief, ${en.content.marks.play}`);
    expect(brief).toHaveAttribute("href", "/en/learn/l3");

    for (const link of screen.getAllByRole("link")) {
      expect(link).not.toHaveAccessibleName(new RegExp(en.content.marks.locked));
    }
  });

  it("is not asked to join a course he already has", async () => {
    mockApi({ user: ENROLLED });
    show();
    await screen.findByRole("link", { name: /What you will make/ });

    expect(screen.queryByRole("heading", { name: en.content.end.heading })).toBeNull();
    expect(screen.queryByRole("link", { name: en.content.end.join })).toBeNull();
  });
});

describe("while it is still asking", () => {
  it("shows quiet rows and claims no figure", async () => {
    mockApi({ hang: true });
    show();

    const waiting = await screen.findByLabelText(en.content.loading);
    expect(waiting).toHaveAttribute("aria-busy", "true");
    // No count while it does not know one: a figure that changes a moment
    // later is worse than one that waits.
    expect(screen.queryByText(/modules,/)).toBeNull();
    // And nothing to follow, so nobody is sent anywhere by a waiting row.
    expect(within(waiting).queryAllByRole("link")).toHaveLength(0);
  });
});

describe("the drawers", () => {
  const bar = (name: RegExp) => screen.findByRole("button", { name });

  it("has the first open and the rest shut, to the keyboard as well", async () => {
    mockApi({});
    show();

    expect(await bar(/Introduction/)).toHaveAttribute("aria-expanded", "true");
    const second = await bar(/AI Fundamentals/);
    expect(second).toHaveAttribute("aria-expanded", "false");
    const drawer = document.getElementById(second.getAttribute("aria-controls") ?? "");
    expect(drawer).toHaveAttribute("inert");
  });

  it("opens one without shutting another", async () => {
    mockApi({});
    show();
    const second = await bar(/AI Fundamentals/);

    await userEvent.setup().click(second);

    expect(second).toHaveAttribute("aria-expanded", "true");
    expect(await bar(/Introduction/)).toHaveAttribute("aria-expanded", "true");
  });

  it("opens the one the address names", async () => {
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
    mockApi({});
    show("en", "#m1");

    await waitFor(async () =>
      expect(await bar(/AI Fundamentals/)).toHaveAttribute("aria-expanded", "true"),
    );
  });

  it("keeps a module that has no lessons yet, with the owner's sentence in it", async () => {
    mockApi({
      outline: {
        ...OUTLINE,
        modules: [
          ...OUTLINE.modules,
          { id: "m3", title: "Clients", description: "Finding the first one.", lessons: [] },
        ],
      },
    });
    show();

    expect(await bar(/Clients/)).toBeInTheDocument();
    expect(screen.getByText("Finding the first one.")).toBeInTheDocument();
  });
});

describe("a free lesson", () => {
  it("plays under its own row, from the free routes, one at a time", async () => {
    mockApi({});
    const { container } = show();
    const user = userEvent.setup();
    const first = await screen.findByRole("button", { name: /What you will make/ });
    // Nothing is asked for until somebody presses.
    expect(container.querySelectorAll("video")).toHaveLength(0);

    await user.click(first);
    expect(first).toHaveAttribute("aria-expanded", "true");
    expect(container.querySelector("video")).toHaveAttribute(
      "poster",
      "/api/course/lessons/l1/poster",
    );

    await user.click(screen.getByRole("button", { name: /Setting up/ }));
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelectorAll("video")).toHaveLength(1);
    expect(container.querySelector("video")).toHaveAttribute(
      "poster",
      "/api/course/lessons/l2/poster",
    );
  });

  it("stops when it is pressed again, and when its drawer is shut", async () => {
    mockApi({});
    const { container } = show();
    const user = userEvent.setup();
    const lesson = await screen.findByRole("button", { name: /What you will make/ });

    await user.click(lesson);
    await user.click(lesson);
    expect(container.querySelectorAll("video")).toHaveLength(0);

    await user.click(lesson);
    await user.click(screen.getByRole("button", { name: /Introduction/ }));
    expect(container.querySelectorAll("video")).toHaveLength(0);
  });

  it("is the only lesson whose own picture is asked for", async () => {
    mockApi({});
    const { container } = show();
    await screen.findByRole("button", { name: /What you will make/ });

    const pictures = [...container.querySelectorAll("img")].map((img) => img.getAttribute("src"));
    expect(pictures.filter((src) => src?.startsWith("/api/"))).toEqual([
      "/api/course/lessons/l1/poster",
      "/api/course/lessons/l2/poster",
    ]);
    expect(pictures.filter((src) => src?.startsWith("/home/"))).toHaveLength(3);
  });
});

describe("before the lessons are out", () => {
  it("is the same page, all of it locked and nothing promised", async () => {
    mockApi({ outlineStatus: 404 });
    show();

    expect(await screen.findByRole("button", { name: /Introduction/ })).toBeInTheDocument();
    expect(document.querySelectorAll(".co-lesson.is-locked").length).toBeGreaterThan(20);
    expect(document.querySelectorAll(".co-lesson:not(.is-locked)")).toHaveLength(0);
    expect(screen.queryByText(/minutes/)).toBeNull();
    expect(screen.queryByText(en.content.freeWord)).toBeNull();
  });

  it("sends a student to his course from a lock, and never to a made-up lesson", async () => {
    mockApi({ user: ENROLLED, outlineStatus: 404 });
    show();

    const lesson = await screen.findByRole("link", { name: /Program overview/ });
    await waitFor(() => expect(lesson).toHaveAttribute("href", "/en/learn"));
  });
});

describe("while nobody can buy", () => {
  it("gives the owner's contacts and not a green button that leads nowhere", async () => {
    mockApi({ offer: { ...LAUNCH_OFFER, isEnrollmentOpen: false } });
    show();

    expect(await screen.findByRole("heading", { name: en.content.soon.heading })).toBeVisible();
    expect(screen.getByRole("link", { name: "WhatsApp" })).toHaveAttribute(
      "href",
      "https://wa.me/201000000000",
    );
    expect(screen.queryByRole("link", { name: en.content.end.join })).toBeNull();
  });
});

describe("when the server does not answer", () => {
  it("says so and tries again, rather than showing a list that may be wrong", async () => {
    mockApi({ outlineStatus: 500 });
    show();

    expect(
      await screen.findByRole("heading", { name: en.content.failed.heading }),
    ).toBeInTheDocument();
    expect(document.querySelectorAll(".co-lesson")).toHaveLength(0);

    mockApi({});
    await userEvent.setup().click(screen.getByRole("button", { name: en.content.failed.again }));
    expect(await screen.findByRole("button", { name: /Introduction/ })).toBeInTheDocument();
  });
});

describe("in Arabic", () => {
  it("is in Arabic, with the owner's names untouched", async () => {
    mockApi({});
    show("ar");

    expect(
      await screen.findByRole("heading", { name: ar.content.heading, level: 1 }),
    ).toBeInTheDocument();

    const locked = screen.getByRole("link", { name: /The brief/ });
    expect(locked).toHaveAccessibleName(`3. The brief, ${ar.content.marks.locked}`);
    // The owner's English module name is printed as he typed it.
    expect(screen.getByRole("heading", { name: /AI Fundamentals/, level: 2 })).toBeInTheDocument();
  });

  it("marks every name the owner typed as its own direction", async () => {
    mockApi({});
    show("ar");
    await screen.findByRole("heading", { name: ar.content.heading, level: 1 });

    for (const name of document.querySelectorAll(".co-name bdi, .co-t bdi")) {
      expect(name).toHaveAttribute("dir", "auto");
    }
  });
});

describe("a module with nothing in it yet", () => {
  /*
   * The live course has one of these: `after introduction`, with no lesson a
   * student can open. The public outline keeps it on purpose — it shows the
   * shape of the course — while a student's own outline drops it, so the
   * page was promising a module that a paying student would never find, and
   * saying nothing about it. It now says what it is.
   */
  const WITH_EMPTY = {
    ...OUTLINE,
    modules: [
      ...OUTLINE.modules,
      { id: "m3", title: "after introduction", description: null, lessons: [] },
    ],
  };

  it("says it is still being prepared, in English", async () => {
    mockApi({ outline: WITH_EMPTY });
    show("en");

    const row = await screen.findByText("after introduction");
    expect(within(row.closest("li")!).getByText(en.content.beingPrepared)).toBeInTheDocument();
  });

  it("says it in Arabic too", async () => {
    mockApi({ outline: WITH_EMPTY });
    show("ar");

    const row = await screen.findByText("after introduction");
    expect(within(row.closest("li")!).getByText(ar.content.beingPrepared)).toBeInTheDocument();
  });

  it("does not claim a lesson count for it", async () => {
    mockApi({ outline: WITH_EMPTY });
    show("en");

    const row = await screen.findByText("after introduction");
    const bar = within(row.closest("li")!);
    expect(bar.queryByText(/0 lessons/)).not.toBeInTheDocument();
  });

  it("leaves a module that does have lessons alone", async () => {
    mockApi({ outline: WITH_EMPTY });
    show("en");

    const row = await screen.findByText("Introduction");
    const bar = within(row.closest("li")!);
    expect(bar.getByText(/3 lessons/)).toBeInTheDocument();
    expect(bar.queryByText(en.content.beingPrepared)).not.toBeInTheDocument();
  });
});
