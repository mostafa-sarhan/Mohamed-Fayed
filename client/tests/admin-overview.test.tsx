import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import type { Overview } from "../src/features/admin/overview.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";

/**
 * The Overview page.
 *
 * The three things worth holding still: the sentence says what the server
 * said, the month strip draws one block per student and marks today, and
 * "Waiting for you" only lists what is actually waiting — and says so when
 * nothing is.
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

/** A short December: enough days to have a yesterday, a today and a tomorrow. */
const DAYS = [
  { day: "2026-12-01", joined: 0, amountCents: 0, emails: [] },
  { day: "2026-12-02", joined: 2, amountCents: 500_000, emails: ["a@example.com", "b@example.com"] },
  { day: "2026-12-03", joined: 1, amountCents: 250_000, emails: ["c@example.com"] },
  { day: "2026-12-04", joined: 0, amountCents: 0, emails: [] },
];

const OVERVIEW: Overview = {
  now: "2026-12-03T10:00:00.000Z",
  today: "2026-12-03",
  month: { year: 2026, month: 12, days: DAYS },
  takenCents: 750_000,
  joined: 3,
  currency: "EGP",
  offer: {
    isRunning: true,
    seatsLeft: 37,
    seatsTotal: 40,
    priceCents: 350_000,
    fullPriceCents: 550_000,
  },
  waiting: {
    transfers: 0,
    lessonsWithoutVideo: 2,
    modulesWithoutTitle: 0,
    noWhatsappNumber: true,
    noPrice: false,
    courseUnpublished: false,
    flaggedStudents: 0,
  },
};

const quiet = {
  ...OVERVIEW,
  takenCents: 0,
  joined: 0,
  month: { year: 2026, month: 12, days: DAYS.map((day) => ({ ...day, joined: 0, amountCents: 0, emails: [] })) },
  waiting: {
    transfers: 0,
    lessonsWithoutVideo: 0,
    modulesWithoutTitle: 0,
    noWhatsappNumber: false,
    noPrice: false,
    courseUnpublished: false,
    flaggedStudents: 0,
  },
} satisfies Overview;

type Handler = (url: string) => Response | Promise<Response>;

function serve(handler: Handler) {
  const calls: string[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      calls.push(url);
      if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
      if (url.includes("/admin/overview")) return await handler(url);
      return json(200, OWNER);
    }),
  );

  return calls;
}

function renderAdmin(entry = "/admin") {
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

describe("the overview", () => {
  it("says what the month took and who joined", async () => {
    serve(() => json(200, OVERVIEW));
    renderAdmin();

    await screen.findByText("The course took EGP 7,500 in December, from 3 students.");

    // The section's name is the heading; the sentence is what is read.
    expect(screen.getByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
  });

  it("draws a block for every student and marks today", async () => {
    serve(() => json(200, OVERVIEW));
    renderAdmin();

    // The month is drawn twice — once for a phone, once for a computer —
    // so each day is found twice, and that is the point of the count.
    const busy = await screen.findAllByRole("button", {
      name: "2 December: 2 students, EGP 5,000",
    });
    expect(busy).toHaveLength(2);

    expect(screen.getAllByRole("button", { name: "1 December: nobody" })).toHaveLength(2);
    expect(screen.getAllByText("today", { exact: false }).length).toBeGreaterThan(0);
  });

  it("shows the emails of a day when it is pressed", async () => {
    const user = userEvent.setup();
    serve(() => json(200, OVERVIEW));
    renderAdmin();

    const days = await screen.findAllByRole("button", {
      name: "2 December: 2 students, EGP 5,000",
    });
    await user.click(days[0] as HTMLElement);

    const note = (await screen.findAllByRole("status"))[0] as HTMLElement;
    expect(within(note).getByText("a@example.com")).toBeInTheDocument();
    expect(within(note).getByText("b@example.com")).toBeInTheDocument();
  });

  it("lists only what is waiting, and sends each one somewhere", async () => {
    serve(() => json(200, OVERVIEW));
    renderAdmin();

    await screen.findByText("2 lessons with no video");
    expect(screen.getByText("The WhatsApp number is empty")).toBeInTheDocument();
    expect(screen.queryByText("The course is hidden")).not.toBeInTheDocument();

    expect(screen.getByRole("link", { name: "Upload the videos" })).toHaveAttribute(
      "href",
      "/admin/course",
    );
    expect(screen.getByRole("link", { name: "Add it" })).toHaveAttribute(
      "href",
      "/admin/settings",
    );
  });

  it("says so when nothing is waiting", async () => {
    serve(() => json(200, quiet));
    renderAdmin();

    await screen.findByText("Nothing is waiting for you. All done.");
  });

  it("is calm on the first day, with no sales yet", async () => {
    serve(() => json(200, quiet));
    renderAdmin();

    await screen.findByText(
      "Nothing sold yet. The page is live and the first sale will show up here.",
    );
  });

  it("counts the seats the price counts", async () => {
    serve(() => json(200, OVERVIEW));
    renderAdmin();

    await screen.findByText("37 places left at EGP 3,500");
    expect(screen.getByText("After that the price goes back to EGP 5,500")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "3 of 40 taken" })).toBeInTheDocument();
  });

  it("shrinks a busy day's blocks rather than letting the row grow", async () => {
    serve(() =>
      json(200, {
        ...OVERVIEW,
        month: {
          ...OVERVIEW.month,
          days: [
            { day: "2026-12-01", joined: 0, amountCents: 0, emails: [] },
            {
              day: "2026-12-02",
              joined: 11,
              amountCents: 2_750_000,
              emails: Array.from({ length: 11 }, (_, at) => `${String(at)}@example.com`),
            },
            { day: "2026-12-03", joined: 1, amountCents: 250_000, emails: ["c@example.com"] },
          ],
        },
      }),
    );
    renderAdmin();

    const [busy] = await screen.findAllByRole("button", {
      name: "2 December: 11 students, EGP 27,500",
    });

    // Eleven blocks, each told to take the smaller of its full height and
    // an eleventh of the track — so eleven of them, with the gaps between,
    // still come to no more than the track is tall.
    const blocks = (busy as HTMLElement).querySelectorAll("span[aria-hidden]");
    expect(blocks).toHaveLength(11);

    const tall = Number(/([\d.]+)px/.exec((blocks[0] as HTMLElement).style.height)?.[1]);
    expect(tall).toBeLessThan(22);

    // Six blocks is as tall as the row ever gets: 6 × 22 with 5 gaps of 3.
    expect(blocks.length * tall + (blocks.length - 1) * 3).toBeLessThan(6 * 22 + 5 * 3 + 1);
  });

  it("draws a bar instead of squares when the offer is a big one", async () => {
    serve(() =>
      json(200, {
        ...OVERVIEW,
        offer: { ...OVERVIEW.offer, seatsLeft: 60, seatsTotal: 150 },
      }),
    );
    renderAdmin();

    const bar = await screen.findByRole("img", { name: "90 of 150 taken" });
    expect(bar.querySelectorAll("span")).toHaveLength(0);
    expect(screen.getByText("60 places left at EGP 3,500")).toBeInTheDocument();
  });

  it("leaves the seats out when no offer is running", async () => {
    serve(() =>
      json(200, {
        ...OVERVIEW,
        offer: { ...OVERVIEW.offer, isRunning: false, seatsLeft: null, seatsTotal: null },
      }),
    );
    renderAdmin();

    await screen.findByText("The course took EGP 7,500 in December, from 3 students.");
    expect(screen.queryByText(/places left/)).not.toBeInTheDocument();
  });

  it("offers another try when the server will not answer", async () => {
    let asked = 0;
    serve(() => {
      asked += 1;
      return asked === 1 ? json(500, { error: { code: "SERVER_ERROR" } }) : json(200, OVERVIEW);
    });
    const user = userEvent.setup();
    renderAdmin();

    await user.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByText("The course took EGP 7,500 in December, from 3 students.");
  });
});
