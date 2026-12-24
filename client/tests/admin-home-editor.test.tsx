import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import { dropped, moved } from "../src/features/admin/useHomeEditor";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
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
    heroSubtitle: pair("", ""),
    heroCtaLabel: pair("Join the course", "اشترك"),
    mentorName: pair("Mohamed Fayed", "محمد فايد"),
    mentorRole: pair("", ""),
    mentorBio: pair("", ""),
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
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ThemeProvider>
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

  it("shows the other language beside the one being edited", async () => {
    // Translating without the original in view is how two languages drift.
    serve();
    renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    expect(screen.getByText("اعمل إعلانات.")).toBeInTheDocument();
  });

  it("switches which language the boxes hold", async () => {
    serve();
    renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    await userEvent.click(screen.getByRole("tab", { name: "العربية" }));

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

    expect(await screen.findByRole("alert")).toHaveTextContent(/headline is empty in English/i);
    // And nothing was sent: the owner is told before the round trip.
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("refuses to save when the dark scene is not three films", async () => {
    serve();
    renderAdmin();

    await screen.findByDisplayValue("Make commercials with AI.");
    const marks = screen.getAllByRole("checkbox", { name: "In the dark scene" });
    await userEvent.click(marks[0]!);

    expect(await screen.findByText(/2 of 3 marked/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/exactly 3 films/i);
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

    await screen.findByDisplayValue("Make commercials with AI.");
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

describe("reordering in the editor", () => {
  it("moves a film with the buttons", async () => {
    serve();
    renderAdmin();

    await screen.findByDisplayValue("Film 1");
    await userEvent.click(screen.getByRole("button", { name: "Move Film 3 up" }));

    // The list is the order: the third film's caption box is now second.
    const captions = screen
      .getAllByLabelText("Caption")
      .map((box) => (box as HTMLInputElement).value);
    expect(captions).toEqual(["Film 1", "Film 3", "Film 2"]);
  });

  it("will not move the first one up", async () => {
    serve();
    renderAdmin();

    await screen.findByDisplayValue("Film 1");
    expect(screen.getByRole("button", { name: "Move Film 1 up" })).toBeDisabled();
  });
});
