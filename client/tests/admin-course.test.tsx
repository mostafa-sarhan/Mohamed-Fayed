import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import type { CourseOverview, LessonDetail } from "../src/features/admin/course.api";
import type { VideoState } from "../src/features/admin/video.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";

/**
 * The course page and one lesson.
 *
 * A data router, not MemoryRouter: the lesson page asks before leaving with
 * unsaved changes, and `useBlocker` only exists on a data router. Using one
 * here also means the back button in these tests is the real one.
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

const lesson = (
  id: string,
  title: string,
  position: number,
  extra: Partial<CourseOverview["modules"][number]["lessons"][number]> = {},
) => ({
  id,
  title,
  position,
  isPreview: false,
  isPublished: true,
  durationSec: 742,
  fileCount: 0,
  videoStatus: "READY" as const,
  videoPercent: null,
  visibleToStudents: true,
  ...extra,
});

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
      title: "Foundations",
      description: null,
      position: 0,
      lessons: [lesson("les_a", "A", 0), lesson("les_b", "B", 1)],
    },
    {
      id: "mod_2",
      title: "AI visuals",
      description: null,
      position: 1,
      lessons: [lesson("les_c", "C", 0)],
    },
  ],
};

const LESSON: LessonDetail = {
  id: "les_a",
  title: "A",
  description: "What a prompt is.",
  isPreview: false,
  isPublished: true,
  durationSec: 742,
  videoStatus: "READY",
  visibleToStudents: true,
  hiddenReason: null,
  moduleId: "mod_1",
  moduleTitle: "Foundations",
  lessonNumber: 1,
  moduleNumber: 1,
  modules: [
    { id: "mod_1", title: "Foundations" },
    { id: "mod_2", title: "AI visuals" },
  ],
  files: [],
  studentsWithProgress: 0,
};

/**
 * The course as it would be after an order was written.
 *
 * The real endpoint answers with the arrangement it has just saved, and the
 * page adopts that answer — so a fake that always replies with the original
 * course would undo every move the moment it answered, and these tests would
 * be measuring the fake.
 */
function asOrdered(sent: { modules: { id: string; lessonIds: string[] }[] }): CourseOverview {
  const lessons = new Map(
    COURSE.modules.flatMap((module) => module.lessons.map((one) => [one.id, one] as const)),
  );
  const titles = new Map(COURSE.modules.map((module) => [module.id, module.title] as const));

  return {
    ...COURSE,
    modules: sent.modules.map((module, index) => ({
      id: module.id,
      title: titles.get(module.id) ?? module.id,
      description: null,
      position: index,
      lessons: module.lessonIds.map((id, at) => ({ ...lessons.get(id)!, position: at })),
    })),
  };
}

/**
 * A promise with its resolve kept to hand.
 *
 * Several tests need a request to stay open while something else happens, and
 * `let resolve = null` assigned inside a callback narrows to `null` as far as
 * the compiler is concerned — it cannot see the callback run. This keeps the
 * type honest.
 */
function held<T>(): { promise: Promise<T>; settle: (value: T) => void } {
  let settle!: (value: T) => void;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function serve(handler: Handler) {
  const calls: { url: string; method: string; body: unknown }[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = urlOf(input);
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method: init?.method ?? "GET", body });
      return await handler(url, init);
    }),
  );

  return calls;
}

/** No video, in the shape the server answers with. */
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

/**
 * A signed-in owner, with the course routes left to the test.
 *
 * The video state is answered here rather than in every test: the lesson
 * page asks for it on load, and a test about unsaved changes has no business
 * knowing that. A test that is about the video passes the state it wants as
 * the second argument.
 */
const base =
  (handler: Handler, video: Partial<VideoState> = {}): Handler =>
  (url, init) => {
    if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
    if (/\/video$/u.test(url) && (init?.method ?? "GET") === "GET") {
      return json(200, { ...NO_VIDEO, ...video });
    }
    if (url.includes("/admin/course")) return handler(url, init);
    return json(200, OWNER);
  };

let router: ReturnType<typeof createMemoryRouter>;

function renderAdmin(entry = "/admin/course") {
  router = createMemoryRouter(
    [{ path: "/admin/*", element: <AdminApp /> }],
    { initialEntries: [entry] },
  );

  return render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
}

const onCourse = () => screen.findByRole("heading", { level: 1, name: "Course" });

/**
 * Text with its invisible formatting characters taken out.
 *
 * Names the owner typed are wrapped in a directional isolate before they go
 * into one of our sentences, which puts two zero-width characters into the
 * text. A reader never sees them; a string comparison does.
 */
const plain = (text: string): string => text.replace(/\p{Cf}/gu, "");
const dialog = () => screen.getByRole("dialog");

/** The lesson titles as the page has them now, module by module. */
const shown = (): string[][] =>
  screen
    .getAllByRole("region")
    .filter((node) => (node.getAttribute("aria-label") ?? "").startsWith("Module"))
    .map((module) =>
      within(module)
        .getAllByRole("link", { name: /^[A-Z]$/ })
        .map((link) => link.textContent ?? ""),
    );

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

/* -- the page's states ----------------------------------------------------- */

describe("the course page's states", () => {
  it("says it is loading, then shows the course", async () => {
    serve(base(() => json(200, COURSE)));

    renderAdmin();
    await onCourse();

    expect(screen.getByText("Loading…")).toBeInTheDocument();
    // The course's own name is wrapped in a directional isolate before it
    // goes into this sentence, so the match ignores formatting characters.
    // See src/i18n/isolate.ts and the tests at the end of this file.
    await screen.findByText(
      (_, node) => plain(node?.textContent ?? "").includes("AI Commercials · 2 modules · 3 lessons"),
      // The paragraph itself: a `textContent` matcher would otherwise match
      // every ancestor of it as well.
      { selector: "p" },
    );
    expect(shown()).toEqual([["A", "B"], ["C"]]);
  });

  it("explains when there is no course at all", async () => {
    serve(base(() => json(404, { error: { code: "NO_COURSE", message: "None." } })));

    renderAdmin();
    await screen.findByText(/There is no course on this site yet/);
  });

  it("offers Try again when the course could not be read", async () => {
    let attempts = 0;
    serve(
      base(() => {
        attempts += 1;
        return attempts === 1
          ? json(500, { error: { code: "INTERNAL", message: "No." } })
          : json(200, COURSE);
      }),
    );

    renderAdmin();
    const user = userEvent.setup();

    await screen.findByRole("button", { name: "Try again" });
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await screen.findByText(/AI Commercials/);
  });

  it("asks for the first module when there are none", async () => {
    serve(
      base(() =>
        json(200, { ...COURSE, moduleCount: 0, lessonCount: 0, modules: [] }),
      ),
    );

    renderAdmin();
    await screen.findByText("Start with your first module");
  });

  /**
   * An answer that arrives without its lists.
   *
   * The type says `modules` is always there and the server always sends it,
   * so this is about the answer that did not come from the server as it
   * stands: a proxy that trimmed it, a deployment half rolled out, a cached
   * body from an older shape. The page used to read `course.modules.some`
   * before it drew anything, so a missing list was a blank screen and a
   * thrown `undefined` rather than the empty state it already has.
   */
  it("draws the empty state when the course arrives without its modules", async () => {
    serve(base(() => json(200, { ...COURSE, moduleCount: 0, lessonCount: 0, modules: undefined })));

    renderAdmin();
    await screen.findByText("Start with your first module");
  });

  it("draws a module that arrives without its lessons", async () => {
    serve(
      base(() =>
        json(200, {
          ...COURSE,
          lessonCount: 0,
          modules: [{ id: "mod_1", title: "Foundations", description: null, position: 0 }],
        }),
      ),
    );

    renderAdmin();
    await screen.findByText("No lessons yet.");
  });

  it("says a module has no lessons yet", async () => {
    serve(
      base(() =>
        json(200, {
          ...COURSE,
          modules: [{ id: "mod_1", title: "Foundations", position: 0, lessons: [] }],
        }),
      ),
    );

    renderAdmin();
    await screen.findByText("No lessons yet.");
  });
});

/* -- ordering -------------------------------------------------------------- */

describe("ordering", () => {
  /** Saves whatever it is sent, and answers with that arrangement. */
  const servingOrder = (
    answer: (
      sent: { modules: { id: string; lessonIds: string[] }[] },
    ) => Response | Promise<Response> = (sent) => json(200, asOrdered(sent)),
  ) =>
    serve(
      base((url, init) => {
        if (url.endsWith("/course/order") && init?.method === "PUT") {
          return answer(JSON.parse(init.body as string) as Parameters<typeof asOrdered>[0]);
        }
        return json(200, COURSE);
      }),
    );

  it("moves a lesson down with the button and sends the whole order", async () => {
    const user = userEvent.setup();
    const calls = servingOrder();

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "Move A down" }));

    // On screen at once, before the server has said anything.
    expect(shown()).toEqual([["B", "A"], ["C"]]);

    await waitFor(() =>
      expect(calls.some((call) => call.url.endsWith("/course/order"))).toBe(true),
    );
    const sent = calls.find((call) => call.url.endsWith("/course/order"))?.body;
    expect(sent).toEqual({
      modules: [
        { id: "mod_1", lessonIds: ["les_b", "les_a"] },
        { id: "mod_2", lessonIds: ["les_c"] },
      ],
    });
  });

  it("carries a lesson into the next module when it steps off the end", async () => {
    const user = userEvent.setup();
    const calls = servingOrder();

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "Move B down" }));

    expect(shown()).toEqual([["A"], ["B", "C"]]);
    await waitFor(() =>
      expect(calls.find((call) => call.url.endsWith("/course/order"))?.body).toEqual({
        modules: [
          { id: "mod_1", lessonIds: ["les_a"] },
          { id: "mod_2", lessonIds: ["les_b", "les_c"] },
        ],
      }),
    );
  });

  it("keeps the focus on the button that moved it, and says where it went", async () => {
    const user = userEvent.setup();
    servingOrder();

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "Move A down" }));

    // The same control, on the row that moved: pressing it again moves it
    // again, which is what repeated nudging needs.
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toBe("Move A down"),
    );

    const status = screen.getByRole("status");
    expect(status.textContent).toContain("A, now 2 of 2 in Foundations.");
  });

  /**
   * The case a browser found and jsdom did not.
   *
   * Nudging something to the very top disables Move up — and a disabled
   * control cannot hold focus, so the browser blurs it and focus falls to the
   * body. The keyboard user is then at the start of the document, several
   * dozen tabs from the row they were arranging.
   */
  it("keeps focus on the row when the button that moved it becomes disabled", async () => {
    const user = userEvent.setup();
    servingOrder();

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    // B to the top of its module: Move up is then disabled.
    await user.click(screen.getByRole("button", { name: "Move B up" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Move B up" })).toBeDisabled());
    // Focus moved to the other direction, which still works, on the same row.
    await waitFor(() =>
      expect(document.activeElement?.getAttribute("aria-label")).toBe("Move B down"),
    );
    expect(document.activeElement?.closest("[data-sortable]")?.getAttribute("data-sortable")).toBe(
      "les_b",
    );
  });

  it("disables Move up at the very top and Move down at the very bottom", async () => {
    serve(base(() => json(200, COURSE)));

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    expect(screen.getByRole("button", { name: "Move A up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move C down" })).toBeDisabled();
    // And not in the middle.
    expect(screen.getByRole("button", { name: "Move B up" })).toBeEnabled();
  });

  it("puts the old order back when saving fails, and says so", async () => {
    const user = userEvent.setup();
    // Held open, so the moved order can be seen on screen before the refusal
    // lands. Answering straight away would mean the move and the undo both
    // happen inside the click, and the test could only see the end of it.
    const refusal = held<Response>();
    servingOrder(() => refusal.promise);

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "Move A down" }));

    // Moved at once, before the server has said anything.
    expect(shown()).toEqual([["B", "A"], ["C"]]);

    refusal.settle(json(500, { error: { code: "INTERNAL", message: "No." } }));

    await screen.findByText(/wasn’t saved/);
    // And back to the order the server is known to hold.
    expect(shown()).toEqual([["A", "B"], ["C"]]);
  });

  /**
   * Four nudges in a row. Only one request may be in flight, and what the
   * server is finally told has to be where the owner stopped — not one of the
   * orders they passed through.
   */
  it("does not let quick repeated moves save out of order", async () => {
    const user = userEvent.setup();
    const first = held<Response>();
    let opened = false;
    const sent: unknown[] = [];

    serve(
      base((url, init) => {
        if (url.endsWith("/course/order") && init?.method === "PUT") {
          sent.push(JSON.parse(init.body as string));
          // The first save is held open while more moves happen.
          const order = JSON.parse(init.body as string) as Parameters<typeof asOrdered>[0];
          if (!opened) {
            opened = true;
            return first.promise;
          }
          return json(200, asOrdered(order));
        }
        return json(200, COURSE);
      }),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "Move A down" }));
    await waitFor(() => expect(sent).toHaveLength(1));

    // Three more while the first is still open.
    await user.click(screen.getByRole("button", { name: "Move A up" }));
    await user.click(screen.getByRole("button", { name: "Move A down" }));
    await user.click(screen.getByRole("button", { name: "Move A up" }));

    // Still one: the rest collapsed into "send the current order next".
    expect(sent).toHaveLength(1);

    first.settle(json(200, COURSE));

    // One more request, carrying where the owner actually stopped.
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[1]).toEqual({
      modules: [
        { id: "mod_1", lessonIds: ["les_a", "les_b"] },
        { id: "mod_2", lessonIds: ["les_c"] },
      ],
    });
  });

  it("reloads and explains when the course changed somewhere else", async () => {
    const user = userEvent.setup();
    let reads = 0;

    serve(
      base((url, init) => {
        if (url.endsWith("/course/order") && init?.method === "PUT") {
          return json(409, { error: { code: "COURSE_CHANGED", message: "Changed." } });
        }
        reads += 1;
        return json(200, reads === 1 ? COURSE : { ...COURSE, title: "AI Commercials v2" });
      }),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "Move A down" }));

    await screen.findByText(/changed somewhere else/);
    // And the list on screen is the one the server has now.
    await screen.findByText(/AI Commercials v2/);
  });

  it("moves a module and sends the modules in their new order", async () => {
    const user = userEvent.setup();
    const calls = servingOrder();

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "Move AI visuals up" }));

    await waitFor(() =>
      expect(calls.find((call) => call.url.endsWith("/course/order"))?.body).toEqual({
        modules: [
          { id: "mod_2", lessonIds: ["les_c"] },
          { id: "mod_1", lessonIds: ["les_a", "les_b"] },
        ],
      }),
    );
    expect(screen.getByRole("status").textContent).toContain("AI visuals, now 1 of 2.");
  });
});

/* -- dragging -------------------------------------------------------------- */

describe("dragging", () => {
  /**
   * The browser's own drag and drop, driven by hand.
   *
   * jsdom fires no drag events of its own, so these dispatch the four that
   * matter in the order a browser would. That is the whole contract: a
   * `dataTransfer` written on dragstart (Firefox will not begin a drag
   * without it), a `preventDefault` on dragover (or the drop never comes),
   * and the drop itself.
   */
  function transfer() {
    const data = new Map<string, string>();
    return {
      effectAllowed: "",
      dropEffect: "",
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
    };
  }

  function dragFromTo(from: Element, to: Element) {
    const dataTransfer = transfer();

    const fire = (node: Element, type: string): Event => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: dataTransfer });
      node.dispatchEvent(event);
      return event;
    };

    fire(from, "dragstart");
    const over = fire(to, "dragover");
    fire(to, "drop");
    fire(from, "dragend");

    return { dataTransfer, over };
  }

  const rowOf = (lessonId: string): Element =>
    document.querySelector(`[data-lesson-row="${lessonId}"]`)!;

  it("moves a lesson onto another row and saves the whole order", async () => {
    const calls = serve(
      base((url, init) => {
        if (url.endsWith("/course/order") && init?.method === "PUT") {
          return json(200, asOrdered(JSON.parse(init.body as string) as Parameters<typeof asOrdered>[0]));
        }
        return json(200, COURSE);
      }),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    // C, from the second module, dropped on A in the first.
    dragFromTo(rowOf("les_c"), rowOf("les_a"));

    await waitFor(() =>
      expect(calls.find((call) => call.url.endsWith("/course/order"))?.body).toEqual({
        modules: [
          { id: "mod_1", lessonIds: ["les_c", "les_a", "les_b"] },
          { id: "mod_2", lessonIds: [] },
        ],
      }),
    );
  });

  it("accepts the dragover, or the drop would never arrive", async () => {
    serve(base(() => json(200, COURSE)));

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    const { over, dataTransfer } = dragFromTo(rowOf("les_b"), rowOf("les_a"));

    expect(over.defaultPrevented).toBe(true);
    // Written on dragstart: Firefox will not begin a drag without it.
    expect(dataTransfer.getData("text/plain")).toBe("les_b");
  });

  it("drops a lesson onto a module header to put it at the end", async () => {
    const calls = serve(
      base((url, init) =>
        url.endsWith("/course/order") && init?.method === "PUT"
          ? json(200, asOrdered(JSON.parse(init.body as string) as Parameters<typeof asOrdered>[0]))
          : json(200, COURSE),
      ),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    const visuals = screen
      .getAllByRole("region")
      .find((node) => node.getAttribute("aria-label")?.includes("AI visuals"))!;
    // The header is the card's first child: a module is dragged by it, and a
    // lesson dropped on it joins the end of that module.
    dragFromTo(rowOf("les_a"), visuals.firstElementChild!);

    await waitFor(() =>
      expect(calls.find((call) => call.url.endsWith("/course/order"))?.body).toEqual({
        modules: [
          { id: "mod_1", lessonIds: ["les_b"] },
          { id: "mod_2", lessonIds: ["les_c", "les_a"] },
        ],
      }),
    );
  });

  it("does nothing when a lesson is dropped where it already is", async () => {
    const calls = serve(base(() => json(200, COURSE)));

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    dragFromTo(rowOf("les_a"), rowOf("les_a"));

    await waitFor(() => expect(shown()).toEqual([["A", "B"], ["C"]]));
    expect(calls.some((call) => call.url.endsWith("/course/order"))).toBe(false);
  });

  it("reorders the modules when one is dropped on another", async () => {
    const calls = serve(
      base((url, init) =>
        url.endsWith("/course/order") && init?.method === "PUT"
          ? json(200, asOrdered(JSON.parse(init.body as string) as Parameters<typeof asOrdered>[0]))
          : json(200, COURSE),
      ),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    const cards = screen
      .getAllByRole("region")
      .filter((node) => (node.getAttribute("aria-label") ?? "").startsWith("Module"));

    dragFromTo(cards[1]!.firstElementChild!, cards[0]!.firstElementChild!);

    await waitFor(() =>
      expect(calls.find((call) => call.url.endsWith("/course/order"))?.body).toEqual({
        modules: [
          { id: "mod_2", lessonIds: ["les_c"] },
          { id: "mod_1", lessonIds: ["les_a", "les_b"] },
        ],
      }),
    );
  });
});

/* -- switches -------------------------------------------------------------- */

describe("the switches", () => {
  it("shows the saved value and does not move until the server answers", async () => {
    const user = userEvent.setup();
    const saving = held<Response>();

    serve(
      base((url, init) => {
        if (url.includes("/course/lessons/les_a") && init?.method === "PATCH") {
          return saving.promise;
        }
        return json(200, COURSE);
      }),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    const preview = screen.getByRole("switch", { name: "Free preview for A" });
    expect(preview).toHaveAttribute("aria-checked", "false");

    await user.click(preview);

    // Still off, and now disabled: the value on screen is the server's.
    expect(preview).toHaveAttribute("aria-checked", "false");
    expect(preview).toBeDisabled();

    saving.settle(json(200, { ...LESSON, isPreview: true }));
    await waitFor(() => expect(preview).toBeEnabled());
  });

  it("leaves a switch as it was when saving fails, and says why", async () => {
    const user = userEvent.setup();
    serve(
      base((url, init) => {
        if (url.includes("/course/lessons/les_a") && init?.method === "PATCH") {
          return json(500, { error: { code: "INTERNAL", message: "No." } });
        }
        return json(200, COURSE);
      }),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("switch", { name: "Free preview for A" }));

    await screen.findByText(/The switch is as it was/);
    expect(screen.getByRole("switch", { name: "Free preview for A" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  /**
   * Turning the course off closes buying for everyone who has not bought
   * yet. That is worth a question — and the question has to explain the rule,
   * because "unpublish" sounds like it takes the course away from the
   * students who paid for it, and it does not.
   */
  it("asks before taking the course off the site, and explains the rule", async () => {
    const user = userEvent.setup();
    const calls = serve(
      base((url, init) =>
        url.endsWith("/course") && init?.method === "PATCH"
          ? json(200, { ...COURSE, isPublished: false })
          : json(200, COURSE),
      ),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("switch", { name: "Published" }));

    await screen.findByRole("dialog");
    expect(within(dialog()).getByText(/nobody new can buy it/i)).toBeInTheDocument();
    expect(
      within(dialog()).getByText(/Students who already have access keep everything/i),
    ).toBeInTheDocument();

    // Nothing sent until the question is answered.
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);

    await user.click(within(dialog()).getByRole("button", { name: "Unpublish" }));

    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Published" })).toHaveAttribute(
        "aria-checked",
        "false",
      ),
    );
  });

  it("publishes the course without asking", async () => {
    const user = userEvent.setup();
    const calls = serve(
      base((url, init) =>
        url.endsWith("/course") && init?.method === "PATCH"
          ? json(200, COURSE)
          : json(200, { ...COURSE, isPublished: false }),
      ),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("switch", { name: "Published" }));

    await waitFor(() =>
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ isPublished: true }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

/* -- modules and lessons --------------------------------------------------- */

describe("adding and deleting", () => {
  it("adds a module", async () => {
    const user = userEvent.setup();
    const calls = serve(
      base((url, init) =>
        url.endsWith("/course/modules") && init?.method === "POST"
          ? json(201, COURSE)
          : json(200, COURSE),
      ),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "Add module" }));
    await user.type(within(dialog()).getByLabelText("Module title"), "Sound");
    await user.click(within(dialog()).getByRole("button", { name: "Add module" }));

    await waitFor(() =>
      expect(calls.find((call) => call.method === "POST")?.body).toEqual({ title: "Sound" }),
    );
  });

  it("will not delete a module that still has lessons, and says what to do", async () => {
    const user = userEvent.setup();
    const calls = serve(base(() => json(200, COURSE)));

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "More for Foundations" }));
    await user.click(screen.getByRole("button", { name: "Delete module" }));

    await screen.findByRole("dialog");
    expect(within(dialog()).getByText(/still has 2 lessons/)).toBeInTheDocument();
    expect(within(dialog()).getByText(/Move them to another module/)).toBeInTheDocument();
    expect(within(dialog()).queryByRole("button", { name: "Delete module" })).toBeNull();
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("deletes an empty module after asking", async () => {
    const user = userEvent.setup();
    const empty = {
      ...COURSE,
      modules: [{ id: "mod_1", title: "Foundations", position: 0, lessons: [] }],
    };
    const calls = serve(
      base((_url, init) => (init?.method === "DELETE" ? json(200, empty) : json(200, empty))),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    await user.click(screen.getByRole("button", { name: "More for Foundations" }));
    await user.click(screen.getByRole("button", { name: "Delete module" }));

    await screen.findByText(/is empty, so nothing of the course goes with it/);
    await user.click(within(dialog()).getByRole("button", { name: "Delete module" }));

    await waitFor(() =>
      expect(calls.some((call) => call.method === "DELETE" && call.url.endsWith("/modules/mod_1"))).toBe(
        true,
      ),
    );
  });

  it("adds a lesson to the module whose button was pressed", async () => {
    const user = userEvent.setup();
    const calls = serve(
      base((url, init) =>
        url.endsWith("/course/lessons") && init?.method === "POST"
          ? json(201, { course: COURSE, lessonId: "les_new" })
          : json(200, COURSE),
      ),
    );

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    const visuals = screen
      .getAllByRole("region")
      .find((node) => node.getAttribute("aria-label")?.includes("AI visuals"));
    await user.click(within(visuals!).getByRole("button", { name: "Add lesson" }));

    await user.type(within(dialog()).getByLabelText("Lesson title"), "New lesson");
    await user.click(within(dialog()).getByRole("button", { name: "Add lesson" }));

    await waitFor(() =>
      expect(calls.find((call) => call.method === "POST")?.body).toEqual({
        moduleId: "mod_2",
        title: "New lesson",
      }),
    );
  });

  it("says a new lesson starts hidden", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, COURSE)));

    renderAdmin();
    await screen.findByText(/AI Commercials/);

    const foundations = screen
      .getAllByRole("region")
      .find((node) => node.getAttribute("aria-label")?.includes("Foundations"));
    await user.click(within(foundations!).getByRole("button", { name: "Add lesson" }));

    expect(
      within(dialog()).getByText(/hidden from students until you publish it/),
    ).toBeInTheDocument();
  });

  it("marks a lesson students cannot see", async () => {
    serve(
      base(() =>
        json(200, {
          ...COURSE,
          modules: [
            {
              ...COURSE.modules[0]!,
              lessons: [
                lesson("les_a", "A", 0, { isPublished: false, visibleToStudents: false }),
              ],
            },
          ],
        }),
      ),
    );

    renderAdmin();
    await screen.findByText("Hidden");
    // Both tags: hidden is about publishing, Ready is about the video.
    expect(screen.getByText("Ready")).toBeInTheDocument();
  });
});

/* -- the lesson page ------------------------------------------------------- */

const file = (id: string, title: string, bytes = 245_760) => ({
  id,
  title,
  originalName: title,
  sizeBytes: bytes,
  position: 0,
  createdAt: "2026-12-23T09:00:00.000Z",
});

describe("the lesson page's states", () => {
  it("loads, then shows the lesson and where it sits", async () => {
    serve(base(() => json(200, LESSON)));

    renderAdmin("/admin/course/lessons/les_a");

    await screen.findByRole("heading", { level: 1, name: "A" });
    // The module's name is wrapped in a directional isolate before it goes
    // into this sentence, the same as the course's name in the summary line
    // above, so the match ignores formatting characters. See `plain`.
    expect(
      screen.getByText((_, node) =>
        plain(node?.textContent ?? "") === "Module 1 · Foundations · lesson 1",
      ),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveValue("A");
    expect(screen.getByLabelText(/What the student will learn/)).toHaveValue("What a prompt is.");
  });

  /**
   * The guard answers 404 to a signed-in student, so a 404 here is ambiguous
   * — and treating it as a lost session would sign the owner out whenever
   * they followed a stale link.
   */
  it("says a lesson is not there without signing the owner out", async () => {
    serve(
      base((url) =>
        url.includes("/course/lessons/")
          ? json(404, { error: { code: "LESSON_NOT_FOUND", message: "No." } })
          : json(200, COURSE),
      ),
    );

    renderAdmin("/admin/course/lessons/nope");

    await screen.findByRole("heading", { level: 1, name: "Lesson not found" });
    // Still inside the dashboard, not back at the door.
    expect(screen.getByRole("link", { name: "Back to the course" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/admin/course/lessons/nope");
  });

  it("offers Try again when the lesson could not be read", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    serve(
      base(() => {
        attempts += 1;
        return attempts === 1
          ? json(500, { error: { code: "INTERNAL", message: "No." } })
          : json(200, LESSON);
      }),
    );

    renderAdmin("/admin/course/lessons/les_a");

    await user.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { level: 1, name: "A" });
  });

  it("says why students cannot see it, and still lets it be published", async () => {
    const user = userEvent.setup();
    const calls = serve(
      base((_url, init) =>
        init?.method === "PATCH"
          ? json(200, { ...LESSON, isPublished: true, hiddenReason: "no_video" })
          : json(200, {
              ...LESSON,
              isPublished: false,
              videoStatus: null,
              visibleToStudents: false,
              hiddenReason: "unpublished",
            }),
      ),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    expect(screen.getByText(/isn’t published/)).toBeInTheDocument();

    await user.click(screen.getByRole("switch", { name: "Published" }));

    await waitFor(() =>
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ isPublished: true }),
    );
    // Published, and the page explains that students still cannot see it.
    await screen.findByText(/it has no video/);
  });
});

describe("the Video card", () => {
  it("offers a drop zone and Choose file when there is no video", async () => {
    serve(base(() => json(200, { ...LESSON, videoStatus: null, durationSec: null })));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    expect(within(card).getByText("No video")).toBeInTheDocument();
    expect(within(card).getByText(/Drag a video here/)).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Choose file" })).toBeEnabled();

    // The line about video being next was true for one stage and is now
    // the thing this card does.
    expect(within(card).queryByText(/next thing being built/)).toBeNull();
    expect(screen.queryByText(/Preview as student/i)).toBeNull();
  });

  it("shows the file picker's accept list, so the dialog offers videos only", async () => {
    serve(base(() => json(200, { ...LESSON, videoStatus: null, durationSec: null })));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    const picker = within(card).getByLabelText("Choose a video file");
    expect(picker).toHaveAttribute("accept", ".mp4,.mov,.m4v,.webm,.mkv");
  });

  it("plays the video, with its length and size, once it is ready", async () => {
    serve(
      base(() => json(200, LESSON), {
        status: "READY",
        originalName: "lesson-2-3.mp4",
        // Over an hour, to prove the hours are shown.
        durationSec: 4504,
        width: 1920,
        height: 1080,
        sizeBytes: 1_288_490_188,
        variants: ["1080p", "720p", "480p"],
        hasPoster: true,
      }),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    await within(card).findByText("Ready");

    // 4504 seconds is 1:15:04, not 75:04.
    expect(within(card).getByText(/1:15:04/)).toBeInTheDocument();
    expect(within(card).getByText(/1080p/)).toBeInTheDocument();
    expect(within(card).getByText(/1\.2 GB/)).toBeInTheDocument();

    expect(within(card).getByRole("button", { name: "Replace" })).toBeEnabled();
    expect(within(card).getByRole("button", { name: "Remove video" })).toBeEnabled();
  });

  it("warns what removing a video does to students before it does it", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON), { status: "READY", durationSec: 60, height: 720 }));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });
    await screen.findByText("Ready");

    await user.click(screen.getByRole("button", { name: "Remove video" }));

    const asked = await screen.findByRole("dialog");
    expect(within(asked).getByText(/Students will no longer see this lesson/)).toBeInTheDocument();
  });

  it("offers to carry on an upload the page was reloaded in the middle of", async () => {
    serve(
      base(() => json(200, LESSON), {
        status: "UPLOADING",
        percent: 40,
        upload: {
          originalName: "lesson-2-3.mp4",
          totalBytes: 1_000_000_000,
          receivedBytes: 400_000_000,
          lastModifiedMs: 1_700_000_000_000,
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
        },
      }),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    await within(card).findByText("lesson-2-3.mp4");
    expect(within(card).getByText(/40% of/)).toBeInTheDocument();
    expect(within(card).getByText(/same file again to carry on/)).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Choose the file" })).toBeEnabled();
  });

  /**
   * The video on the lesson stays watchable while a replacement is prepared.
   *
   * The browser walk found this the other way round: clicking Replace took
   * the player off the page, so an owner swapping a video on a live course
   * watched the lesson go blank for the length of the encode — while
   * students, correctly, carried on watching the old one the whole time.
   * The card was reading `status`, which describes what is being prepared,
   * and ignoring `playable`, which describes what is being served.
   */
  it("keeps the current video on the page while a replacement is processing", async () => {
    serve(
      base(() => json(200, LESSON), {
        status: "PROCESSING",
        percent: 40,
        originalName: "new-take.mp4",
        playable: true,
        hasPoster: true,
      }),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    await within(card).findByText(/Preparing it for streaming/u);
    expect(within(card).getByText(/Students are still watching/u)).toBeInTheDocument();
    expect(within(card).getByLabelText("The video currently on A")).toBeInTheDocument();
  });

  it("does not offer a player when there is nothing to play yet", async () => {
    serve(
      base(() => json(200, LESSON), {
        status: "PROCESSING",
        percent: 40,
        originalName: "first-take.mp4",
        playable: false,
      }),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    await within(card).findByText(/Preparing it for streaming/u);
    expect(within(card).queryByText(/Students are still watching/u)).not.toBeInTheDocument();
  });

  it("says why a video failed, and offers to try again", async () => {
    serve(
      base(() => json(200, LESSON), {
        status: "FAILED",
        reason: "This video could not be prepared for streaming. It may be damaged.",
      }),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    await within(card).findByText("Video failed");
    expect(within(card).getByText(/may be damaged/)).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Try again" })).toBeEnabled();
  });

  it("shows Processing with how far it has got, and says it carries on alone", async () => {
    serve(base(() => json(200, LESSON), { status: "PROCESSING", percent: 42 }));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    await within(card).findByText("Processing");

    const bar = within(card).getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "42");
    // The owner has no reason to sit and watch a forty-minute encode.
    expect(within(card).getByText(/You can leave this page/)).toBeInTheDocument();
  });

  /**
   * And how much longer it will be.
   *
   * Preparing is the longer of the two waits — a one-hour lesson is the
   * better part of an hour of encoding — and it used to show a bare
   * percentage. "You can leave this page" only reassures next to a figure
   * saying how long for; alone it reads as "we have no idea".
   */
  it("says how much longer the preparing has to go", async () => {
    // A quarter done, twenty minutes in: an hour left.
    serve(
      base(() => json(200, LESSON), {
        status: "PROCESSING",
        percent: 25,
        preparingSeconds: 20 * 60,
      }),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    await within(card).findByText(/about 60 minutes left/);

    // The bar says what it is for, which is no longer "uploading".
    expect(within(card).getByRole("progressbar")).toHaveAccessibleName(/Preparing/);
  });

  /** And says nothing at all rather than a figure it cannot stand behind. */
  it("gives no estimate in the first moments of preparing", async () => {
    serve(
      base(() => json(200, LESSON), { status: "PROCESSING", percent: 1, preparingSeconds: 3 }),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const card = screen.getByRole("region", { name: "Video" });
    await within(card).findByText("Processing");
    expect(within(card).queryByText(/left/)).not.toBeInTheDocument();
  });
});

describe("saving the lesson", () => {
  it("says Saved only after the server has answered", async () => {
    const user = userEvent.setup();
    const answer = held<Response>();

    serve(
      base((_url, init) => (init?.method === "PATCH" ? answer.promise : json(200, LESSON))),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await user.type(screen.getByLabelText("Title"), " more");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    // Nothing claimed yet.
    expect(screen.getByRole("status").textContent).not.toContain("Saved");
    expect(screen.getByRole("button", { name: "Saving…" })).toBeInTheDocument();

    answer.settle(json(200, { ...LESSON, title: "A more" }));

    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Saved."));
  });

  it("holds Save changes until something has changed", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();

    await user.type(screen.getByLabelText("Title"), "!");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
  });

  it("sends the title, the description and the module together", async () => {
    const user = userEvent.setup();
    const calls = serve(
      base((_url, init) => (init?.method === "PATCH" ? json(200, LESSON) : json(200, LESSON))),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "Renamed");
    await user.selectOptions(screen.getByLabelText("Module"), "mod_2");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({
        title: "Renamed",
        description: "What a prompt is.",
        moduleId: "mod_2",
      }),
    );
  });

  it("sends nothing for a description that has been emptied", async () => {
    const user = userEvent.setup();
    const calls = serve(base(() => json(200, LESSON)));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await user.clear(screen.getByLabelText(/What the student will learn/));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() =>
      expect(
        (calls.find((call) => call.method === "PATCH")?.body as { description: unknown })
          .description,
      ).toBeNull(),
    );
  });
});

describe("leaving with unsaved changes", () => {
  it("asks before going back to the course", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await user.type(screen.getByLabelText("Title"), " changed");
    await user.click(screen.getByRole("link", { name: "Back to the course" }));

    await screen.findByRole("dialog");
    expect(within(dialog()).getByText(/haven’t been saved/)).toBeInTheDocument();
    // Still on the lesson until the question is answered.
    expect(router.state.location.pathname).toBe("/admin/course/lessons/les_a");

    await user.click(within(dialog()).getByRole("button", { name: "Stay here" }));
    expect(router.state.location.pathname).toBe("/admin/course/lessons/les_a");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("goes when the owner says to go", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await user.type(screen.getByLabelText("Title"), " changed");
    await user.click(screen.getByRole("link", { name: "Back to the course" }));

    await screen.findByRole("dialog");
    await user.click(within(dialog()).getByRole("button", { name: "Leave" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/course"));
  });

  it("does not ask when nothing has changed", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await user.click(screen.getByRole("link", { name: "Back to the course" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/course"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not ask after the changes have been saved", async () => {
    const user = userEvent.setup();
    serve(
      base((_url, init) =>
        init?.method === "PATCH" ? json(200, { ...LESSON, title: "A changed" }) : json(200, LESSON),
      ),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await user.type(screen.getByLabelText("Title"), " changed");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toContain("Saved."));

    await user.click(screen.getByRole("link", { name: "Back to the course" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/course"));
  });

  /**
   * The browser's own question, for the one case nothing of ours can catch:
   * the tab being closed. It is registered only while there is something to
   * lose, because a `beforeunload` listener that is always there stops the
   * page being put in the back-forward cache.
   */
  it("has the browser ask too, and only while there is something to lose", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    /*
     * The behaviour, not the registration: a `beforeunload` that is answered
     * — `preventDefault` called — is what makes the browser ask. Nothing of
     * ours can be shown here; closing a tab is the browser's own dialog.
     */
    const asked = (): boolean => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(asked()).toBe(false);

    await user.type(screen.getByLabelText("Title"), " changed");
    await waitFor(() => expect(asked()).toBe(true));

    // Typed back to what the server holds: nothing to lose, nothing to ask.
    await user.clear(screen.getByLabelText("Title"));
    await user.type(screen.getByLabelText("Title"), "A");
    await waitFor(() => expect(asked()).toBe(false));
  });
});

describe("lesson files", () => {
  it("lists them with their size, as links that download", async () => {
    serve(base(() => json(200, { ...LESSON, files: [file("f1", "Prompt template.pdf")] })));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const link = screen.getByRole("link", { name: "Prompt template.pdf" });
    expect(link).toHaveAttribute(
      "href",
      "/api/admin/course/lessons/les_a/files/f1",
    );
    expect(link).toHaveAttribute("download", "Prompt template.pdf");
    expect(screen.getByText("240 KB")).toBeInTheDocument();
  });

  it("says what files are for when there are none", async () => {
    serve(base(() => json(200, LESSON)));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    expect(screen.getByText(/Worksheets, prompt templates/)).toBeInTheDocument();
  });

  it("removes a file", async () => {
    const user = userEvent.setup();
    const calls = serve(
      base((_url, init) =>
        init?.method === "DELETE"
          ? json(200, { ...LESSON, files: [] })
          : json(200, { ...LESSON, files: [file("f1", "Prompt template.pdf")] }),
      ),
    );

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("link", { name: "Prompt template.pdf" });

    await user.click(screen.getByRole("button", { name: /Remove Prompt template\.pdf/ }));

    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.method === "DELETE" && call.url.endsWith("/lessons/les_a/files/f1"),
        ),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Prompt template.pdf" })).toBeNull(),
    );
  });

  it("stops at twenty files and says so", async () => {
    const many = Array.from({ length: 20 }, (_unused, n) =>
      file(`f${String(n)}`, `file-${String(n)}.pdf`),
    );
    serve(base(() => json(200, { ...LESSON, files: many })));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    expect(screen.getByRole("button", { name: "Add file" })).toBeDisabled();
    expect(screen.getByText(/most files it can have/)).toBeInTheDocument();
  });
});

/* -- uploading ------------------------------------------------------------ */

/**
 * A stand-in for XMLHttpRequest.
 *
 * jsdom has no real one that will take a body and report progress, and the
 * upload exists to report progress: `fetch` cannot, which is the whole reason
 * the upload is written against XHR. So the double is the seam — it records
 * what was sent and lets a test drive the progress, the answer and the abort
 * by hand.
 */
type FakeXhr = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
  aborted: boolean;
  progress: (loaded: number, total: number) => void;
  answer: (status: number, body: unknown) => void;
  fail: () => void;
  abortFromServer: () => void;
};

function fakeXhr(): { requests: FakeXhr[] } {
  const requests: FakeXhr[] = [];

  /*
   * `new Fake()` yields the object this returns, which is why there is no
   * `this` anywhere: a constructor that returns an object gets that object,
   * and the handle the test drives can then close over the same variables the
   * code under test reads.
   */
  function Fake() {
    const events = new EventTarget();
    const upload = new EventTarget();

    const xhr = {
      status: 0,
      statusText: "",
      responseText: "",
      withCredentials: false,
      upload,
      open(method: string, url: string) {
        record.method = method;
        record.url = url;
      },
      setRequestHeader(name: string, value: string) {
        record.headers[name] = value;
      },
      addEventListener(name: string, handler: EventListener) {
        events.addEventListener(name, handler);
      },
      send(body: unknown) {
        record.body = body;
      },
      abort() {
        record.aborted = true;
        events.dispatchEvent(new Event("abort"));
      },
    };

    const record: FakeXhr = {
      method: "",
      url: "",
      headers: {},
      body: undefined,
      aborted: false,
      progress(loaded, total) {
        const event = new Event("progress") as Event & {
          lengthComputable: boolean;
          loaded: number;
          total: number;
        };
        event.lengthComputable = true;
        event.loaded = loaded;
        event.total = total;
        upload.dispatchEvent(event);
      },
      answer(status, body) {
        xhr.status = status;
        xhr.responseText = JSON.stringify(body);
        events.dispatchEvent(new Event("load"));
      },
      fail() {
        events.dispatchEvent(new Event("error"));
      },
      abortFromServer() {
        events.dispatchEvent(new Event("abort"));
      },
    };

    requests.push(record);
    return xhr;
  }

  vi.stubGlobal("XMLHttpRequest", Fake);
  return { requests };
}

/** Puts a file into the hidden input the Add file button clicks. */
async function choose(user: ReturnType<typeof userEvent.setup>, name: string, bytes = 2048) {
  const picked = new File([new Uint8Array(bytes)], name, { type: "application/pdf" });
  await user.upload(screen.getByLabelText(/Choose a file/), picked);
  return picked;
}

describe("uploading a file", () => {
  it("sends the bytes raw, with the name in a header", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));
    const { requests } = fakeXhr();

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await choose(user, "Prompt template.pdf");

    await waitFor(() => expect(requests).toHaveLength(1));
    const sent = requests[0]!;
    expect(sent.method).toBe("POST");
    expect(sent.url).toBe("/api/admin/course/lessons/les_a/files");
    expect(sent.headers["Content-Type"]).toBe("application/octet-stream");
    // Percent-encoded, because a header is bytes.
    expect(sent.headers["X-File-Name"]).toBe(encodeURIComponent("Prompt template.pdf"));
    expect(sent.body).toBeInstanceOf(File);
  });

  it("keeps an Arabic name intact through the header", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));
    const { requests } = fakeXhr();

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const name = "ملخص الدرس.pdf";
    await choose(user, name);

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(decodeURIComponent(requests[0]!.headers["X-File-Name"]!)).toBe(name);
  });

  it("shows progress while it goes up", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));
    const { requests } = fakeXhr();

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await choose(user, "big.pdf");
    await waitFor(() => expect(requests).toHaveLength(1));

    requests[0]!.progress(512, 2048);

    const bar = await screen.findByRole("progressbar", { name: /Uploading big\.pdf/ });
    await waitFor(() => expect(bar).toHaveAttribute("aria-valuenow", "25"));
    expect(screen.getByText("25%")).toBeInTheDocument();
  });

  it("shows the file once the server has it, and stops showing progress", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));
    const { requests } = fakeXhr();

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await choose(user, "Prompt template.pdf");
    await waitFor(() => expect(requests).toHaveLength(1));

    requests[0]!.answer(201, { ...LESSON, files: [file("f1", "Prompt template.pdf")] });

    await screen.findByRole("link", { name: "Prompt template.pdf" });
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("can be cancelled, and leaves nothing behind", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));
    const { requests } = fakeXhr();

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await choose(user, "big.pdf");
    await waitFor(() => expect(requests).toHaveLength(1));
    requests[0]!.progress(512, 2048);

    await user.click(await screen.findByRole("button", { name: "Cancel" }));

    expect(requests[0]!.aborted).toBe(true);
    await screen.findByText(/big\.pdf was cancelled/);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByRole("link", { name: "big.pdf" })).toBeNull();
  });

  it("says why a file was refused, and lets it be tried again", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));
    const { requests } = fakeXhr();

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await choose(user, "huge.pdf");
    await waitFor(() => expect(requests).toHaveLength(1));
    requests[0]!.answer(413, { error: { code: "FILE_TOO_LARGE", message: "Too big." } });

    await screen.findByText(/huge\.pdf is over 200 MB/);
    // Add file works again straight away: nothing is stuck.
    expect(screen.getByRole("button", { name: "Add file" })).toBeEnabled();

    await choose(user, "small.pdf");
    await waitFor(() => expect(requests).toHaveLength(2));
  });

  it("names the rule for each kind of refusal", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));
    const { requests } = fakeXhr();

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    /*
     * All named .pdf on purpose. The picker itself only offers the allowed
     * kinds — see the test below — so a refused *kind* does not arrive
     * through this input in practice; it arrives when a file has been
     * renamed, or from a client that is not this page. What is being checked
     * here is that each refusal is explained in words that name the rule.
     */
    const cases: [string, string, RegExp][] = [
      ["FILE_TYPE_REFUSED", "drawing.pdf", /isn’t a kind of file students can be given/],
      ["FILE_CONTENT_MISMATCH", "fake.pdf", /isn’t really the kind of file its name says/],
      ["TOO_MANY_FILES", "another.pdf", /already has 20 files/],
    ];

    for (const [code, name, says] of cases) {
      const before = requests.length;
      await choose(user, name);
      await waitFor(() => expect(requests.length).toBe(before + 1));
      requests[before]!.answer(415, { error: { code, message: "No." } });
      await screen.findByText(says);

      await user.click(screen.getByRole("button", { name: "Dismiss" }));
    }
  });

  it("only offers the kinds the server will take", async () => {
    serve(base(() => json(200, LESSON)));

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    const accept = screen.getByLabelText(/Choose a file/).getAttribute("accept") ?? "";
    expect(accept.split(",")).toEqual([
      ".pdf",
      ".zip",
      ".docx",
      ".xlsx",
      ".pptx",
      ".txt",
      ".csv",
      ".png",
      ".jpg",
      ".jpeg",
      ".webp",
    ]);
    // The ones that are refused however they arrive.
    expect(accept).not.toContain("svg");
    expect(accept).not.toContain("html");
  });

  it("says plainly when the upload could not be sent at all", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));
    const { requests } = fakeXhr();

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await choose(user, "notes.pdf");
    await waitFor(() => expect(requests).toHaveLength(1));
    requests[0]!.fail();

    await screen.findByText(/notes\.pdf couldn’t be uploaded — the server didn’t answer/);
  });

  it("asks before leaving while a file is still going up", async () => {
    const user = userEvent.setup();
    serve(base(() => json(200, LESSON)));
    const { requests } = fakeXhr();

    renderAdmin("/admin/course/lessons/les_a");
    await screen.findByRole("heading", { level: 1, name: "A" });

    await choose(user, "big.pdf");
    await waitFor(() => expect(requests).toHaveLength(1));

    await user.click(screen.getByRole("link", { name: "Back to the course" }));

    await screen.findByRole("dialog");
    expect(within(dialog()).getByText(/hasn’t finished uploading/)).toBeInTheDocument();

    await user.click(within(dialog()).getByRole("button", { name: "Leave" }));

    // Leaving cancels it rather than letting it finish into a page that is
    // no longer there.
    expect(requests[0]!.aborted).toBe(true);
    await waitFor(() => expect(router.state.location.pathname).toBe("/admin/course"));
  });
});

/**
 * The owner's own names, inside our sentences.
 *
 * A course called "01-GETTING CLIENTS" dropped into an Arabic sentence comes
 * out with the leading number at the far end, because digits and hyphens take
 * their direction from the text around them. The name is wrapped in an
 * isolate before it goes in, which is `<bdi>` in a string — needed here
 * because the sentence is built by the dictionary as a string and an element
 * cannot be put inside one.
 *
 * jsdom does no reordering, so what is asserted is that the isolate is there.
 * The ordering itself was checked in a browser.
 */
describe("a course name inside a sentence", () => {
  const FSI = "\u2068";
  const PDI = "\u2069";

  it("is wrapped so the sentence cannot reorder it", async () => {
    serve(base(() => json(200, { ...COURSE, title: "01-GETTING CLIENTS" })));
    renderAdmin();
    await onCourse();

    const summary = await screen.findByText(
      (_, node) => (node?.textContent ?? "").includes(`${FSI}01-GETTING CLIENTS${PDI}`),
      { selector: "p" },
    );
    expect(summary).toBeInTheDocument();
  });

  it("names the module the same way when asking for a new lesson", async () => {
    serve(
      base(() =>
        json(200, {
          ...COURSE,
          modules: [{ ...COURSE.modules[0]!, title: "02-SETUP" }, COURSE.modules[1]!],
        }),
      ),
    );
    const user = userEvent.setup();
    renderAdmin();
    await onCourse();

    await user.click(screen.getAllByRole("button", { name: "Add lesson" })[0]!);
    expect(
      within(dialog()).getByText(
        (_, node) => (node?.textContent ?? "").includes(`${FSI}02-SETUP${PDI}`),
        { selector: "p" },
      ),
    ).toBeInTheDocument();
  });
});
