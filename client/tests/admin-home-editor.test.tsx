import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFigure } from "../src/features/admin/home-editor/rows";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import { dropped, moved } from "../src/features/admin/useHomeEditor";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { ADMIN_WORDS } from "../src/i18n/admin-words";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";
import { isOverview, QUIET_OVERVIEW } from "./helpers/overview";

/**
 * The owner editing the home page.
 *
 * Three things are worth protecting here and the rest is form-filling: that
 * the page cannot be saved incomplete, that the preview frame is only ever
 * posted to on our own origin, and that reordering moves what it says it
 * moves.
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

const pair = (en: string, ar: string) => ({ en, ar });

const SITE = {
  savedAt: "2026-12-24T03:00:00.000Z",
  home: {
    heroKicker: pair("A recorded course", "كورس مسجّل"),
    heroTitle: pair("Make commercials with AI.", "اعمل إعلانات."),
    heroSubtitle: pair("All of it.", "كله."),
    heroCtaLabel: pair("Join the course", "اشترك"),
    mentorName: pair("Mohamed Fayed", "محمد فايد"),
    mentorRole: pair("", ""),
    mentorBio: pair("A director.", "مخرج."),
    footerDescription: pair("From your first prompt.", "من أول برومبت."),
    galleryLead: pair("Real work, every lesson.", "شغل حقيقي في كل درس."),
    audiences: [
      { heading: pair("Beginners", "المبتدئين"), body: pair("Start here.", "ابدأ من هنا.") },
      { heading: pair("Designers", "المصممين"), body: pair("Go further.", "كمّل أبعد.") },
    ],
    numbers: [
      { value: 150, suffix: "+", label: pair("Brands", "براند") },
      { value: 320, suffix: "+", label: pair("Projects", "مشروع") },
    ],
    trailerSrc: null,
    trailerPosterSrc: null,
    mentorPhotoSrc: null,
    films: ["a", "b", "c"].map((id, at) => ({
      id,
      caption: pair(`Film ${String(at + 1)}`, `فيلم ${String(at + 1)}`),
      isVisible: true,
      isInScene: true,
      src: `/api/site/media/${id}`,
      posterSrc: null,
    })),
    logos: [],
    questions: [],
  },
  settings: {
    whatsappNumber: null,
    supportEmail: null,
    instapayHandle: null,
    replyTime: null,
    isRegistrationOpen: true,
    isCardPaymentOn: true,
    isInstapayOn: true,
    address: pair("", ""),
    socials: [],
  },
};

type Handler = (url: string, init?: RequestInit) => Response | undefined;

function serve(handler?: Handler) {
  const calls: { url: string; method: string; body: unknown }[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = urlOf(input);
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method: init?.method ?? "GET", body });

      const given = handler?.(url, init);
      if (given !== undefined) return Promise.resolve(given);

      if (url.endsWith("/account/sessions")) return Promise.resolve(json(200, { sessions: [] }));
      if (isOverview(url)) return Promise.resolve(json(200, QUIET_OVERVIEW));
      if (url.includes("/admin/site")) return Promise.resolve(json(200, SITE));
      return Promise.resolve(json(200, OWNER));
    }),
  );

  return calls;
}

function renderAdmin(entry = "/admin/home-page") {
  // A data router, because leaving with unsaved changes is asked about.
  const router = createMemoryRouter([{ path: "/admin/*", element: <AdminApp /> }], {
    initialEntries: [entry],
  });
  return render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
}

beforeEach(() => {
  resetAdminRefreshState();
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the editor", () => {
  it("opens with the page as it was saved", async () => {
    serve();
    renderAdmin();

    expect(await screen.findByDisplayValue("Make commercials with AI.")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Join the course")).toBeInTheDocument();
  });

  it("switches which language the boxes hold", async () => {
    serve();
    renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.click(screen.getByRole("button", { name: "العربي" }));

    expect(screen.getByDisplayValue("اعمل إعلانات.")).toBeInTheDocument();
  });

  it("says when there is something unsaved", async () => {
    serve();
    renderAdmin();

    const headline = await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.type(headline, "!");

    expect(await screen.findByText("Not saved")).toBeInTheDocument();
  });

  it("puts it back when Undo is pressed", async () => {
    serve();
    renderAdmin();

    const headline = await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.type(headline, " extra");
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));

    expect(await screen.findByDisplayValue("Make commercials with AI.")).toBeInTheDocument();
  });

  it("refuses to save an empty box, and names it", async () => {
    const calls = serve();
    renderAdmin();

    const headline = await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.clear(headline);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/empty box in English/i)).toBeInTheDocument();
    // The box itself, not only a sentence about it.
    await waitFor(() => expect(headline).toHaveFocus());
    // And nothing was sent: the owner is told before the round trip.
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("opens the other language when that is the one with a gap", async () => {
    const calls = serve();
    renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.click(screen.getByRole("button", { name: "العربي" }));
    await userEvent.clear(screen.getByDisplayValue("اعمل إعلانات."));
    await userEvent.click(screen.getByRole("button", { name: "English" }));
    // Marked before anybody presses Save.
    expect(screen.getByRole("button", { name: /العربي.*empty/i })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/empty box in Arabic/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /العربي.*empty/i })).toHaveAttribute("aria-pressed", "true");
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("sends the whole page when it is complete", async () => {
    const calls = serve((url, init) =>
      url.includes("/admin/site/home") && init?.method === "PUT"
        ? json(200, SITE)
        : undefined,
    );
    renderAdmin();

    const headline = await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.clear(headline);
    await userEvent.type(headline, "A new headline");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      const put = calls.find((c) => c.method === "PUT");
      expect(put).toBeDefined();
      const body = put?.body as { savedAt: string; home: { heroTitle: { en: string } } };
      expect(body.home.heroTitle.en).toBe("A new headline");
      // The stamp it was shown, so a save made under somebody else's is
      // refused rather than silently winning.
      expect(body.savedAt).toBe(SITE.savedAt);
      // Nothing that is only for drawing: the server refuses a field it does
      // not know, and would refuse the whole page with it.
      for (const field of ["trailer", "trailerPosterSrc", "mentorPhotoSrc"]) {
        expect(body.home).not.toHaveProperty(field);
      }
    });
  });

  it("says plainly when somebody else saved first", async () => {
    serve((url, init) =>
      url.includes("/admin/site/home") && init?.method === "PUT"
        ? json(409, {
            error: { code: "CHANGED_ELSEWHERE", message: "Saved somewhere else." },
          })
        : undefined,
    );
    renderAdmin();

    await userEvent.type(await screen.findByDisplayValue("Make commercials with AI."), "!");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/saved somewhere else/i);
  });

  it("shows the real page in a frame", async () => {
    serve();
    const { container } = renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    const frame = container.querySelector("iframe");

    expect(frame).not.toBeNull();
    // The site itself, not a rendering of it.
    expect(frame?.getAttribute("src")).toBe("/en");
    expect(frame?.getAttribute("title")).toBeTruthy();
  });

  it("posts the draft again when the frame loads", async () => {
    // A message sent to a frame that has not run its listener yet goes
    // nowhere and is never asked for again. Type before the preview has
    // loaded and it would sit there showing last week's page.
    serve();
    const { container } = renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    const frame = container.querySelector("iframe");

    const post = vi.fn();
    Object.defineProperty(frame, "contentWindow", {
      value: { postMessage: post },
      configurable: true,
    });

    await userEvent.type(screen.getByDisplayValue("Make commercials with AI."), "!");
    post.mockClear();

    act(() => {
      frame?.dispatchEvent(new Event("load"));
    });

    await waitFor(() => {
      expect(post).toHaveBeenCalled();
    });
    const sent = post.mock.calls[0]?.[0] as { home: { heroTitle: { en: string } } };
    expect(sent.home.heroTitle.en).toBe("Make commercials with AI.!");
  });

  it("posts the draft to its own origin and nowhere else", async () => {
    // `postMessage` with "*" is the standard way this goes wrong: the frame
    // is ours today and a redirect away from ours tomorrow, and the message
    // carries the whole unpublished page.
    serve();
    const { container } = renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    const frame = container.querySelector("iframe");

    const post = vi.fn();
    Object.defineProperty(frame, "contentWindow", {
      value: { postMessage: post },
      configurable: true,
    });

    await userEvent.type(screen.getByDisplayValue("Make commercials with AI."), "!");

    await waitFor(() => {
      expect(post).toHaveBeenCalled();
    });
    for (const call of post.mock.calls) {
      expect(call[1]).toBe(window.location.origin);
      expect(call[1]).not.toBe("*");
    }
  });
});

describe("putting things in order", () => {
  const rows = ["a", "b", "c", "d"];

  it("moves one up and one down", () => {
    expect(moved(rows, 2, -1)).toEqual(["a", "c", "b", "d"]);
    expect(moved(rows, 1, 1)).toEqual(["a", "c", "b", "d"]);
  });

  it("does nothing at the ends", () => {
    expect(moved(rows, 0, -1)).toEqual(rows);
    expect(moved(rows, 3, 1)).toEqual(rows);
  });

  it("drops one onto another in a single movement", () => {
    // Not eight swaps, which would animate eight times and read wrong.
    expect(dropped(rows, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(dropped(rows, 0, 3)).toEqual(["b", "c", "d", "a"]);
  });

  it("does nothing when dropped on itself or out of range", () => {
    expect(dropped(rows, 1, 1)).toEqual(rows);
    expect(dropped(rows, -1, 2)).toEqual(rows);
    expect(dropped(rows, 1, 9)).toEqual(rows);
  });
});

/** The films' names, in the order the list has them. */
const filmNames = () =>
  screen.getAllByLabelText("Video name").map((box) => (box as HTMLInputElement).value);

describe("the films", () => {
  const SEVEN = {
    ...SITE,
    home: {
      ...SITE.home,
      films: Array.from({ length: 5 }, (_, at) => ({
        id: `work-${String(at + 1)}`,
        builtIn: `work-${String(at + 1)}`,
        assetId: null,
        caption: pair(`Film ${String(at + 1)}`, `فيلم ${String(at + 1)}`),
        isVisible: true,
        isInScene: at < 3,
        src: `/home/work-${String(at + 1)}.mp4`,
        posterSrc: `/home/work-${String(at + 1)}.jpg`,
      })),
    },
  };

  /** The page as it is before anybody has saved it. */
  async function open() {
    const calls = serve((url, init) =>
      url.includes("/admin/site") ? json(200, SEVEN) : void init,
    );
    renderAdmin();
    await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.click(screen.getByRole("button", { name: /^Work videos/ }));
    return calls;
  }
  const put = async (calls: Awaited<ReturnType<typeof open>>) => {
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.some((c) => c.method === "PUT")).toBe(true));
    return (calls.find((c) => c.method === "PUT")?.body as { home: { films: Row[] } }).home.films;
  };
  type Row = { id: string | null; builtIn: string | null; assetId: string | null; isInScene: boolean };

  it("sends the site's own films by name the first time", async () => {
    const calls = await open();
    await userEvent.type(screen.getByDisplayValue("Film 1"), "!");
    const films = await put(calls);
    expect(films.map((film) => [film.id, film.builtIn])).toEqual(
      [1, 2, 3, 4, 5].map((n) => [null, `work-${String(n)}`]),
    );
  });

  it("moves one with the arrow keys", async () => {
    await open();
    screen.getByRole("button", { name: /^Move Film 3/ }).focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(filmNames()).toEqual(["Film 1", "Film 3", "Film 2", "Film 4", "Film 5"]);
  });

  it("keeps the scene at three when a fourth star is pressed", async () => {
    const calls = await open();
    await userEvent.click(screen.getByRole("button", { name: "Film 5: in the big scene" }));
    const films = await put(calls);
    expect(films.map((film) => film.isInScene)).toEqual([false, true, true, false, true]);
  });

  it("will not hide or delete one that is in the scene", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Delete Film 1" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/in the big scene\. Put the star/)).toBeInTheDocument();
  });

  it("asks before deleting, and keeps at least three", async () => {
    await open();
    for (const name of ["Film 4", "Film 5"]) {
      await userEvent.click(screen.getByRole("button", { name: `Delete ${name}` }));
      await userEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }),
      );
    }
    expect(filmNames()).toEqual(["Film 1", "Film 2", "Film 3"]);
  });

  it("asks before leaving with changes that were not saved", async () => {
    await open();
    await userEvent.type(screen.getByDisplayValue("Film 1"), "!");
    await userEvent.click(screen.getAllByRole("link", { name: "Coupons" })[0]!);
    expect(await screen.findByRole("dialog")).toHaveTextContent("Leave without saving?");
  });

  it("refuses a file that is not a video before sending any of it", async () => {
    await open();
    const input = document.querySelector<HTMLInputElement>("#part-work input[type=file]");
    fireEvent.change(input!, { target: { files: [new File(["x"], "page.html")] } });
    expect(await screen.findByText(/^Choose a video/)).toBeInTheDocument();
  });
});

describe("a figure written the way it is read", () => {
  it("is a number and what follows it", () => {
    expect(readFigure("150+")).toEqual({ value: 150, suffix: "+" });
    expect(readFigure("1,200 %")).toEqual({ value: 1200, suffix: "%" });
    expect(readFigure("+")).toBeNull();
    expect(readFigure("")).toBeNull();
  });
});

describe("an Arabic box with no Arabic in it", () => {
  /*
   * The live site has one: the Arabic mentor's name is saved as "Mohamed
   * Fayed", so the Arabic home page introduces him in English and nothing in
   * the dashboard says so. A notice and not an error — his content is his.
   */
  const NOTICE = ADMIN_WORDS.en.home.noArabicHere;

  it("says so under the box", async () => {
    serve();
    renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.click(screen.getByRole("button", { name: "العربي" }));
    const box = screen.getByDisplayValue("اعمل إعلانات.");
    await userEvent.clear(box);
    await userEvent.type(box, "Make commercials with AI.");

    expect(await screen.findByText(NOTICE)).toBeInTheDocument();
  });

  it("says nothing once there is Arabic in it", async () => {
    serve();
    renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.click(screen.getByRole("button", { name: "العربي" }));

    // As saved, every Arabic box holds Arabic.
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("says nothing about the English boxes", async () => {
    serve();
    renderAdmin();

    // English boxes hold English; the notice is only ever about the Arabic.
    await screen.findByDisplayValue("Make commercials with AI.");
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it("does not block saving, and changes nothing he wrote", async () => {
    const calls = serve();
    renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.click(screen.getByRole("button", { name: "العربي" }));
    const box = screen.getByDisplayValue("اعمل إعلانات.");
    await userEvent.clear(box);
    await userEvent.type(box, "Mohamed Fayed");
    await screen.findByText(NOTICE);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(calls.some((c) => c.method === "PUT")).toBe(true);
    });
    const put = calls.filter((c) => c.method === "PUT").at(-1);
    expect(JSON.stringify(put?.body)).toContain("Mohamed Fayed");
  });
});
