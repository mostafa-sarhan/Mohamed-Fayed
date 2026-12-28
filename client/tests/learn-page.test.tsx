import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import type { Lesson, Outline } from "../src/features/learn/learn.types";
import { LearnPage } from "../src/pages/LearnPage";
import { LessonPage } from "../src/pages/LessonPage";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";

/**
 * The student's course, as a page.
 *
 * jsdom has no media engine, so nothing here plays a film: `<video>` has no
 * duration, hls.js is never reached, and a test claiming to check playback
 * would be checking a stub. What is checked is everything around the film —
 * who gets in, what the list says, where the buttons go, what is saved and
 * when — and the film itself is driven in a real browser.
 */

const USER = {
  id: "u1",
  name: null,
  email: "student@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: true,
  isEnrolled: true,
};

const OUTLINE: Outline = {
  course: { id: "c1", title: "Making commercials with AI", subtitle: null },
  modules: [
    {
      id: "m1",
      title: "Introduction",
      description: null,
      lessons: [
        { id: "l1", title: "Program overview", durationSec: 500, lastPositionSec: 0, isCompleted: true },
        { id: "l2", title: "Learning approach", durationSec: 724, lastPositionSec: 90, isCompleted: false },
      ],
    },
    {
      id: "m2",
      title: "AI Fundamentals",
      description: null,
      lessons: [
        { id: "l3", title: "LLMs", durationSec: 870, lastPositionSec: 0, isCompleted: false },
      ],
    },
  ],
  progressPercent: 33,
  lessonsTotal: 3,
  lessonsCompleted: 1,
  resumeLessonId: "l2",
};

const LESSON: Lesson = {
  id: "l2",
  title: "Learning approach",
  description: "How to get the most out of the course.",
  durationSec: 724,
  moduleId: "m1",
  moduleTitle: "Introduction",
  lastPositionSec: 90,
  isCompleted: false,
  files: [
    { id: "f1", title: "Prompt template", sizeBytes: 245_760, originalName: "prompts.pdf" },
  ],
  previousLessonId: "l1",
  nextLessonId: "l3",
};

type Answers = {
  outline?: Outline | { status: number };
  lesson?: Lesson | { status: number };
  user?: typeof USER | null;
};

const sent: { url: string; method: string; body: unknown }[] = [];

function mockServer({ outline = OUTLINE, lesson = LESSON, user = USER }: Answers = {}) {
  sent.length = 0;

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";
      let body: unknown = null;
      if (typeof init?.body === "string") body = JSON.parse(init.body);
      sent.push({ url, method, body });

      const json = (value: unknown, status = 200) =>
        Promise.resolve(
          new Response(JSON.stringify(value), {
            status,
            headers: { "Content-Type": "application/json" },
          }),
        );
      const refuse = (status: number, code: string) =>
        json({ error: { code, message: "no" } }, status);

      if (url.endsWith("/auth/me")) {
        return user === null ? refuse(401, "UNAUTHENTICATED") : json(user);
      }
      if (url.endsWith("/auth/payments")) return json({ payments: [] });

      if (url.endsWith("/learn/course")) {
        if ("status" in outline) return refuse(outline.status, "NOT_ENROLLED");
        return json(outline);
      }
      if (url.includes("/learn/lessons/") && url.endsWith("/position")) {
        return json({ lastPositionSec: (body as { positionSec: number }).positionSec, isCompleted: false });
      }
      if (url.includes("/learn/lessons/") && url.endsWith("/completion")) {
        return json({ lastPositionSec: 90, isCompleted: (body as { completed: boolean }).completed });
      }
      if (url.includes("/learn/lessons/")) {
        if ("status" in lesson) return refuse(lesson.status, "NOT_FOUND");
        // The id in the address wins, so a test can open a lesson in the
        // second module and have the sidebar agree with it.
        const asked = url.split("/learn/lessons/")[1]?.split("?")[0] ?? lesson.id;
        return json({ ...lesson, id: asked });
      }

      return refuse(404, "NOT_FOUND");
    }),
  );
}

function renderCourse(path = "/en/learn", lang: "en" | "ar" = "en") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <WithLanguage lang={lang}>
        <AuthProvider>
          <Routes>
            <Route path="/:lang/learn" element={<LearnPage />} />
            <Route path="/:lang/learn/:lessonId" element={<LessonPage />} />
            <Route path="/:lang/account" element={<h1>Account</h1>} />
            <Route path="/:lang/register" element={<h1>Sign up</h1>} />
          </Routes>
        </AuthProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetRefreshState();
  mockServer();

  /*
   * Say this engine plays HLS by itself.
   *
   * jsdom has no media stack at all: `canPlayType` answers "" to everything,
   * which sends the player down the hls.js branch, where `Hls.isSupported()`
   * is false because there is no MediaSource either — and the player
   * correctly shows "this browser cannot play the video". That is the right
   * answer for jsdom and a useless one to test against, so these tests stand
   * where Safari and every iPhone stand: native HLS. Nothing is fetched —
   * jsdom does not load a video source — so the rest of the file is still
   * about the page and not about the film.
   */
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockImplementation((type: string) =>
    type === "application/vnd.apple.mpegurl" ? "maybe" : "",
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("arriving at the course", () => {
  it("carries on at the lesson the student stopped on", async () => {
    renderCourse("/en/learn");

    // The server decided; the page only followed it.
    expect(await screen.findByRole("heading", { name: "Learning approach", level: 1 })).toBeInTheDocument();
  });

  it("says so kindly when there is nothing to watch yet", async () => {
    mockServer({
      outline: { ...OUTLINE, modules: [], lessonsTotal: 0, lessonsCompleted: 0, progressPercent: 0, resumeLessonId: null },
    });
    renderCourse("/en/learn");

    expect(
      await screen.findByRole("heading", { name: /first lessons are on their way/i }),
    ).toBeInTheDocument();
  });

  it("explains itself to somebody who has not bought the course", async () => {
    mockServer({ outline: { status: 403 } });
    renderCourse("/en/learn");

    expect(
      await screen.findByRole("heading", { name: /do not have the course yet/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join the course" })).toBeInTheDocument();
  });
});

describe("the lesson list", () => {
  it("numbers lessons across the whole course, not within a module", async () => {
    renderCourse("/en/learn/l2");
    const list = await screen.findByRole("navigation", { name: "Course content" });

    // "LLMs" is the first lesson of module two and the third of the course.
    const llms = within(list).getByRole("link", { name: /LLMs/ });
    expect(llms).toHaveTextContent("3");
  });

  it("marks the lesson being watched", async () => {
    renderCourse("/en/learn/l2");
    const list = await screen.findByRole("navigation", { name: "Course content" });

    expect(within(list).getByRole("link", { name: /Learning approach/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("says how far through each module the student is", async () => {
    /* Numbered from 00, in the owner's order, exactly as the course page
       numbers them — a student who learns the modules as 00–07 outside
       should find 00–07 inside. */
    renderCourse("/en/learn/l2");
    expect(await screen.findByText("Module 00, 1 of 2")).toBeInTheDocument();
    expect(screen.getByText("Module 01, 0 of 1")).toBeInTheDocument();
  });

  it("opens the module holding the lesson, and leaves the others shut", async () => {
    // A lesson deep in the course must not arrive behind a list of closed
    // modules with no sign of where it is.
    const { container } = renderCourse("/en/learn/l3");
    await screen.findByRole("navigation", { name: "Course content" });

    const [first, second] = [...container.querySelectorAll("aside details")];
    expect(first?.hasAttribute("open")).toBe(false);
    expect(second?.hasAttribute("open")).toBe(true);
  });

  it("states the progress in words as well as in the bar", async () => {
    renderCourse("/en/learn/l2");
    expect(await screen.findByText("33% done")).toBeInTheDocument();
    expect(screen.getByText("1 of 3 lessons")).toBeInTheDocument();
  });
});

describe("the lesson", () => {
  it("shows what it is about and what comes with it", async () => {
    renderCourse("/en/learn/l2");

    expect(await screen.findByText(LESSON.description!)).toBeInTheDocument();
    const file = screen.getByRole("link", { name: /Prompt template/ });
    expect(file).toHaveAttribute("href", "/api/learn/files/f1");
    expect(file).toHaveTextContent("PDF 240 KB");
  });

  it("offers the lesson before and after", async () => {
    renderCourse("/en/learn/l2");

    expect(await screen.findByRole("link", { name: /Previous/ })).toHaveAttribute(
      "href",
      "/en/learn/l1",
    );
    expect(screen.getByRole("link", { name: /Next/ })).toHaveAttribute("href", "/en/learn/l3");
  });

  it("keeps the shape of the row at a dead end", async () => {
    mockServer({ lesson: { ...LESSON, previousLessonId: null } });
    renderCourse("/en/learn/l2");

    await screen.findByRole("heading", { name: "Learning approach", level: 1 });
    // Still there, still saying "Previous", just not a link: the finish
    // button must not jump sideways on the first lesson of the course.
    const dead = screen.getByText("Previous");
    expect(dead.closest("[aria-disabled]")).not.toBeNull();
    expect(screen.queryByRole("link", { name: /Previous/ })).not.toBeInTheDocument();
  });

  it("marks a lesson finished and says so afterwards", async () => {
    const user = userEvent.setup();
    renderCourse("/en/learn/l2");

    const button = await screen.findByRole("button", { name: "Mark as finished" });
    expect(button).toHaveAttribute("aria-pressed", "false");

    await user.click(button);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Finished" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });

    const call = sent.find((entry) => entry.url.endsWith("/completion"));
    expect(call?.method).toBe("PUT");
    expect(call?.body).toEqual({ completed: true });
  });

  it("can unmark one", async () => {
    const user = userEvent.setup();
    mockServer({ lesson: { ...LESSON, isCompleted: true } });
    renderCourse("/en/learn/l2");

    await user.click(await screen.findByRole("button", { name: "Finished" }));

    await waitFor(() => {
      const call = sent.find((entry) => entry.url.endsWith("/completion"));
      expect(call?.body).toEqual({ completed: false });
    });
  });

  it("sends a student back to the course when the lesson is not theirs", async () => {
    mockServer({ lesson: { status: 404 } });
    renderCourse("/en/learn/l2");

    // Back to /en/learn, which resumes at l2's neighbour — here, the mocked
    // outline's own resume lesson. The point is that it does not sit on a
    // broken page.
    await waitFor(() => {
      expect(screen.queryByRole("heading", { name: "Learning approach", level: 1 })).toBeNull();
    });
  });
});

describe("the player's frame", () => {
  it("draws the student's address over the picture and nowhere else", async () => {
    const { container } = renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    const mark = container.querySelector("[aria-hidden='true'].mix-blend-difference");
    expect(mark?.textContent).toBe("student@example.com");

    // Hidden from anybody listening: hearing your own address every six
    // seconds is noise, and it is already on the account page. Every copy of
    // it on this page is hidden that way, so nothing announces it.
    const spoken = [...container.querySelectorAll("*")].filter(
      (node) =>
        node.textContent === "student@example.com" &&
        node.closest("[aria-hidden='true']") === null,
    );
    expect(spoken).toEqual([]);
  });

  it("does not let the browser draw its own controls", async () => {
    // The browser's control bar carries a download button and a
    // picture-in-picture button on most engines.
    const { container } = renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.hasAttribute("controls")).toBe(false);
    expect(video).toHaveAttribute("playsinline");
    expect(video).toHaveAttribute("poster", "/api/learn/lessons/l2/poster");
  });

  it("can be reached by the keyboard", async () => {
    const { container } = renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    expect(container.querySelector("[aria-label='Lesson video']")).toHaveAttribute("tabindex", "0");
  });

  it("names every control", async () => {
    renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    for (const name of ["Play", "Position in the video", "Speed", "Mute", "Full screen"]) {
      expect(screen.getAllByLabelText(name).length).toBeGreaterThan(0);
    }
  });
});

describe("losing access while the lesson is open", () => {
  it("stops the film and says what happened", async () => {
    // Found in a real browser: the server refused the position save, the
    // page swallowed it, and a short lesson that was already buffered played
    // happily on to its last frame. The save runs every ten seconds whatever
    // the player is doing, so a 403 from it is the earliest honest answer to
    // "is this still allowed?".
    let allowed = true;
    // The stub `mockServer` put in place a moment ago, wrapped rather than
    // replaced: everything else on this page still has to answer.
    const base = globalThis.fetch;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!allowed && url.endsWith("/position")) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: { code: "NOT_ENROLLED", message: "no" } }), {
            status: 403,
            headers: { "Content-Type": "application/json" },
          }),
        );
      }
      return base(input, init);
    });

    const { container } = renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    const film = container.querySelector("video")!;
    allowed = false;

    // Play, move on a little, then pause — which is one of the three moments
    // a position is saved. The two are separate acts because the position the
    // save reads is set while React renders what `timeupdate` changed.
    act(() => {
      film.dispatchEvent(new Event("play"));
      Object.defineProperty(film, "currentTime", { value: 120, configurable: true });
      film.dispatchEvent(new Event("timeupdate"));
    });
    act(() => {
      film.dispatchEvent(new Event("pause"));
    });

    expect(
      await screen.findByRole("heading", { name: /no longer open on this account/i }),
    ).toBeInTheDocument();
    // Not merely paused: off the page, which stops it and frees what it had.
    expect(container.querySelector("video")).toBeNull();
  });

  it("says something different to somebody who never had it", async () => {
    // "You do not have the course yet" to a student who was watching a
    // minute ago is a sentence they know to be false, and doubting it is the
    // reasonable response.
    mockServer({ outline: { status: 403 } });
    renderCourse("/en/learn/l2");

    expect(
      await screen.findByRole("heading", { name: /do not have the course yet/i }),
    ).toBeInTheDocument();
  });
});

describe("resuming a lesson", () => {
  /**
   * The film, once the player has actually attached it.
   *
   * The player reaches hls.js through a dynamic `import()`, and only once
   * that has resolved does it set `src` and start listening for
   * `loadedmetadata`. Dispatching the event before then hits an element
   * nobody is listening to: the seek never runs, and the test reads a
   * `currentTime` of zero. On its own the import settles inside the first
   * `findByRole`, so this passed; in a full run, with fifty-odd jsdom
   * environments competing, it resolved late often enough to fail about one
   * run in three. Waiting for `src` is waiting for the listener, because
   * the player sets one immediately before adding the other.
   */
  async function attachedFilm(container: HTMLElement): Promise<HTMLVideoElement> {
    const film = container.querySelector("video")!;
    await waitFor(() => {
      expect(film.getAttribute("src")).toBeTruthy();
    });
    return film;
  }

  it("starts where the student stopped, once the film can be seeked", async () => {
    // Found in a real browser: the seek was being made the moment the
    // playlist was understood, which is before the element has a duration —
    // so it was accepted and discarded, and every lesson began at zero.
    const { container } = renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    const film = await attachedFilm(container);
    expect(film.currentTime).toBe(0);

    // What a real engine does once it has the metadata.
    Object.defineProperty(film, "duration", { value: 724, configurable: true });
    film.dispatchEvent(new Event("loadedmetadata"));

    expect(Math.round(film.currentTime)).toBe(LESSON.lastPositionSec);
  });

  it("does not drag somebody back who has already moved on", async () => {
    const { container } = renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    const film = await attachedFilm(container);
    film.currentTime = 300;
    film.dispatchEvent(new Event("loadedmetadata"));

    expect(Math.round(film.currentTime)).toBe(300);
  });
});

describe("what the page asks for", () => {
  it("fetches the course once, not once per section", async () => {
    renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    expect(sent.filter((entry) => entry.url.endsWith("/learn/course"))).toHaveLength(1);
  });

  it("asks for no film bytes in a test environment", async () => {
    // jsdom does not fetch a `<video>` source, which is what makes the rest
    // of this file safe to run: no segment, no key, no poster.
    renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    expect(sent.some((entry) => entry.url.includes("/media/"))).toBe(false);
    expect(sent.some((entry) => entry.url.endsWith("/key"))).toBe(false);
  });
});

describe("the way out of a lesson", () => {
  /*
   * A student inside a lesson had no way out at all: the course's own chrome
   * carried no site name, no link home and no link to what the course
   * contains. The only ways back were the browser's own button and one row
   * folded inside the account menu.
   */
  it("carries the site's name, at the start, going home", async () => {
    renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    const home = screen.getByRole("link", { name: "Mohamed Fayed" });
    expect(home).toHaveAttribute("href", "/en");
  });

  it("carries it on the course page too, not only inside a lesson", async () => {
    renderCourse("/en/learn");
    await screen.findByRole("heading", { level: 1 });

    expect(screen.getByRole("link", { name: "Mohamed Fayed" })).toHaveAttribute("href", "/en");
  });

  it("links back to what the course contains", async () => {
    renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    const [content] = screen.getAllByRole("link", { name: /see the full content/i });
    expect(content).toHaveAttribute("href", "/en/content");
  });

  it("offers both on a phone, where the lesson list is folded away", async () => {
    // The sidebar is hidden below the `nav` breakpoint, so a way out that
    // lives only in the sidebar is not a way out on a phone. The name is in
    // the bar either way; the content link is also inside the sheet, which is
    // what the list button opens.
    const user = userEvent.setup();
    renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    expect(screen.getByRole("link", { name: "Mohamed Fayed" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /course content/i }));
    const inSheet = screen.getAllByRole("link", { name: /see the full content/i });
    expect(inSheet.length).toBeGreaterThanOrEqual(1);
  });
});

describe("the end of the last lesson", () => {
  it("leads to the course instead of going dead", async () => {
    // l3 is the last lesson in the outline, so the server sends no next id.
    mockServer({ lesson: { ...LESSON, id: "l3", title: "LLMs", nextLessonId: null } });
    renderCourse("/en/learn/l3");
    await screen.findByRole("heading", { name: "LLMs", level: 1 });

    const onward = screen.getByRole("link", { name: /back to the course/i });
    expect(onward).toHaveAttribute("href", "/en/learn");
    // And there is no dead "Next" left beside it.
    expect(screen.queryByText("Next")).not.toBeInTheDocument();
  });

  it("still goes to the next lesson when there is one", async () => {
    renderCourse("/en/learn/l2");
    await screen.findByRole("heading", { name: "Learning approach", level: 1 });

    expect(screen.getByRole("link", { name: /next/i })).toHaveAttribute("href", "/en/learn/l3");
  });
});

/**
 * Names the owner typed, in a page written the other way round.
 *
 * The bug: a lesson called "01-GETTING CLIENTS" showed as
 * "GETTING CLIENTS-01" in the big title on the Arabic page, while the list
 * beside it had it right. Nothing was wrong with the string — in a
 * right-to-left paragraph the digits and the hyphen are neutral characters
 * that take their direction from what surrounds them, so the leading "01-"
 * was carried to the far end of the Latin run. The list had `dir="auto"` and
 * the title did not.
 *
 * These tests assert the attribute rather than the rendered order, because
 * jsdom has no bidi engine: it will not reorder anything, so a test that
 * read the text back would pass no matter what. The attribute is the fix,
 * and the ordering was checked in a real browser.
 */
describe("a name that reads the other way", () => {
  const NUMBERED = "01-GETTING CLIENTS";

  /** The one element the attribute has to be on, or inherited from. */
  function directionOf(element: HTMLElement): string | null {
    for (let at: HTMLElement | null = element; at !== null; at = at.parentElement) {
      const dir = at.getAttribute("dir");
      if (dir !== null) return dir;
    }
    return null;
  }

  it("lets the big title decide its own direction", async () => {
    mockServer({
      lesson: { ...LESSON, title: NUMBERED },
      outline: {
        ...OUTLINE,
        modules: [
          {
            ...OUTLINE.modules[0]!,
            lessons: [{ ...OUTLINE.modules[0]!.lessons[1]!, title: NUMBERED }],
          },
        ],
      },
    });
    renderCourse("/ar/learn/l2", "ar");

    const title = await screen.findByRole("heading", { level: 1, name: NUMBERED });
    expect(directionOf(title)).toBe("auto");
  });

  it("agrees with the list beside it", async () => {
    mockServer({
      lesson: { ...LESSON, title: NUMBERED },
      outline: {
        ...OUTLINE,
        modules: [
          {
            ...OUTLINE.modules[0]!,
            title: "02-SETUP",
            lessons: [{ ...OUTLINE.modules[0]!.lessons[1]!, title: NUMBERED }],
          },
        ],
      },
    });
    renderCourse("/ar/learn/l2", "ar");

    const heading = await screen.findByRole("heading", { level: 1, name: NUMBERED });
    // Both the title and every copy of the name in the list, including the
    // module's: the two disagreeing is what the owner saw.
    for (const found of screen.getAllByText(NUMBERED)) {
      expect(directionOf(found), `a copy of "${NUMBERED}" had no direction of its own`).toBe("auto");
    }
    for (const found of screen.getAllByText("02-SETUP")) {
      expect(directionOf(found)).toBe("auto");
    }
    expect(directionOf(heading)).toBe("auto");
  });

  it("lets an attached file's name decide too", async () => {
    mockServer({
      lesson: {
        ...LESSON,
        files: [{ id: "f1", title: "03-WORKSHEET", sizeBytes: 1024, originalName: "w.pdf" }],
      },
    });
    renderCourse("/ar/learn/l2", "ar");

    const file = await screen.findByText("03-WORKSHEET");
    expect(directionOf(file)).toBe("auto");
  });
});

/**
 * The address over the picture, inside the real player.
 *
 * The watcher itself is tested in `watermark.test.tsx`; what is checked here
 * is the wiring — that the mark is inside the element that goes full screen,
 * that it is under the controls rather than over them, and that taking it
 * away stops the film.
 */
describe("the watermark in the player", () => {
  async function playerWith(container: HTMLElement) {
    // The page loads before the player exists, so the element is waited for
    // and then waited on: `src` is set when hls.js has resolved, which is
    // also when the player starts listening.
    await waitFor(() => {
      expect(container.querySelector("video")).not.toBeNull();
    });
    const film = container.querySelector("video")!;
    await waitFor(() => {
      expect(film.getAttribute("src")).toBeTruthy();
    });
    return film;
  }

  it("shows the student's own address", async () => {
    const { container } = renderCourse("/en/learn/l2");
    await playerWith(container);

    expect(await screen.findByText(USER.email)).toBeInTheDocument();
  });

  /**
   * Inside the element that goes full screen, not inside the video.
   *
   * Full screen on the `<video>` itself hands the browser's own controls
   * back and takes the mark with them, which is why the wrapper is the
   * target — and why the mark has to be inside that wrapper to survive it.
   */
  it("sits inside the element that goes full screen", async () => {
    const { container } = renderCourse("/en/learn/l2");
    await playerWith(container);

    const mark = await screen.findByText(USER.email);
    const frame = container.querySelector("video")!.parentElement!;
    expect(frame.contains(mark)).toBe(true);
    // The element full screen is asked for is the one with the keyboard
    // handler on it, which is the same wrapper.
    expect(frame.getAttribute("tabindex")).toBe("0");
  });

  /** Under the controls, and never in the way of a click meant for them. */
  it("never covers the controls", async () => {
    const { container } = renderCourse("/en/learn/l2");
    await playerWith(container);

    const mark = await screen.findByText(USER.email);
    expect(mark.className).toContain("pointer-events-none");
    expect(mark.className).toContain("z-10");

    // The bar the buttons live in is above it.
    const bar = container.querySelector(".z-20");
    expect(bar).not.toBeNull();
    expect(bar?.querySelector("input[type=range]")).not.toBeNull();
  });

  /**
   * Taking the mark off stops the film.
   *
   * Paused, not refused: the lesson is still his, the session is untouched,
   * and the mark is already back by the time the film stops — so pressing
   * play carries on from the same second.
   */
  it("pauses the film when the mark is taken away", async () => {
    const { container } = renderCourse("/en/learn/l2");
    const film = await playerWith(container);

    const pause = vi.spyOn(film, "pause").mockImplementation(() => undefined);
    const mark = await screen.findByText(USER.email);
    mark.style.setProperty("display", "none");

    await waitFor(
      () => {
        expect(pause).toHaveBeenCalled();
      },
      { timeout: 3000 },
    );

    // And it is back, with the address it had.
    expect(mark.style.getPropertyValue("display")).toBe("block");
    expect(mark.textContent).toBe(USER.email);
  });
});
