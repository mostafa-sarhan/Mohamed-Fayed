import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import type { Coupon, CouponList } from "../src/features/admin/pricing.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { WithLanguage } from "./helpers/i18n";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { ADMIN_WORDS } from "../src/i18n/admin-words";
import type { Lang } from "../src/i18n/lang";
import { resetRefreshState } from "../src/lib/api";

/**
 * The coupons page, which had no test of its own.
 *
 * What is checked here is mostly the table: that each heading sits over the
 * column it names, in both languages, and that the page survives no rows,
 * one row, a hundred rows and a code far longer than the column. A heading
 * over the wrong column is the kind of fault that reads as correct — every
 * figure is right and every one is in the wrong place — so it is counted
 * rather than eyeballed.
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

/** A percentage code, still running, with a limit and an end date. */
const PERCENT: Coupon = {
  id: "cpn_1",
  code: "FAYED10",
  percentOff: 10,
  amountCents: null,
  maxUses: 50,
  endsAt: "2027-01-31T21:59:59.000Z",
  isActive: true,
  uses: 12,
  payCents: 360_000,
  createdAt: "2026-12-01T10:00:00.000Z",
};

/** A fixed-amount code, switched off, with no limit and no end. */
const AMOUNT: Coupon = {
  id: "cpn_2",
  code: "WELCOME500",
  percentOff: null,
  amountCents: 50_000,
  maxUses: null,
  endsAt: null,
  isActive: false,
  uses: 0,
  payCents: 350_000,
  createdAt: "2026-12-02T10:00:00.000Z",
};

const list = (coupons: Coupon[] = [PERCENT, AMOUNT]): CouponList => ({
  coupons,
  currentPriceCents: 400_000,
  currency: "EGP",
});

type Handler = (url: string, init?: RequestInit) => Response | Promise<Response>;

function serve(handler: Handler) {
  const asked: { url: string; method: string; body: unknown }[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = urlOf(input);
      if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
      if (url.includes("/coupons")) {
        asked.push({
          url,
          method: init?.method ?? "GET",
          body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
        });
        return await handler(url, init);
      }
      return json(200, OWNER);
    }),
  );

  return asked;
}

function renderAdmin(lang: Lang = "en") {
  return render(
    <MemoryRouter initialEntries={["/admin/coupons"]}>
      <WithLanguage lang={lang}>
        <ThemeProvider>
          <Routes>
            <Route path="/admin/*" element={<AdminApp />} />
          </Routes>
        </ThemeProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
}

/**
 * The table, not the stacked cards that stand in for it on a phone.
 *
 * It waits: the heading is drawn before the rows arrive, so waiting on the
 * heading waits for nothing and every query below it would run against
 * "Loading…".
 */
const table = async () => await screen.findByRole("table");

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

describe("the headings and the columns", () => {
  /*
   * The reported fault: headings that did not line up with the columns
   * under them. Said to be fixed in code and never deployed, so it is
   * pinned here.
   */
  it("has one heading for every cell, and the right number of both", async () => {
    serve(() => json(200, list()));
    renderAdmin();
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.en.coupons.title });

    const headings = within(await table()).getAllByRole("columnheader");
    const firstRow = within(await table()).getAllByRole("row")[1]!;
    const cells = within(firstRow).getAllByRole("cell");

    // Six named columns and the unnamed switch at the end.
    expect(headings).toHaveLength(7);
    expect(cells).toHaveLength(headings.length);
  });

  it("puts each heading over the figure it names", async () => {
    serve(() => json(200, list()));
    renderAdmin();
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.en.coupons.title });

    const words = ADMIN_WORDS.en.coupons.table;
    const headings = within(await table())
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent?.trim() ?? "");
    expect(headings).toEqual([
      words.code,
      words.discount,
      words.pays,
      words.used,
      words.ends,
      words.status,
      words.onOrOff,
    ]);

    // And the first row's cells, in the same order, say what those headings
    // promise: the code, 10%, what a student pays, 12 of 50.
    const firstRow = within(await table()).getAllByRole("row")[1]!;
    const cells = within(firstRow).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("FAYED10");
    expect(cells[1]).toHaveTextContent("10%");
    expect(cells[2]).toHaveTextContent("3,600");
    expect(cells[3]).toHaveTextContent("12");
  });

  it("keeps them lined up in Arabic", async () => {
    serve(() => json(200, list()));
    renderAdmin("ar");
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.ar.coupons.title });

    const words = ADMIN_WORDS.ar.coupons.table;
    const headings = within(await table())
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent?.trim() ?? "");
    expect(headings).toEqual([
      words.code,
      words.discount,
      words.pays,
      words.used,
      words.ends,
      words.status,
      words.onOrOff,
    ]);

    const firstRow = within(await table()).getAllByRole("row")[1]!;
    const cells = within(firstRow).getAllByRole("cell");
    // The code stays Latin and left-to-right inside an Arabic page: a
    // student types it off the screen exactly as it is written.
    expect(cells[0]).toHaveTextContent("FAYED10");
    expect(within(cells[0]!).getByText("FAYED10")).toHaveAttribute("dir", "ltr");
    expect(cells[1]).toHaveTextContent("10%");
  });
});

describe("how many rows there are", () => {
  it("says so when there are none, and draws no table", async () => {
    serve(() => json(200, list([])));
    renderAdmin();

    expect(await screen.findByText(ADMIN_WORDS.en.coupons.empty)).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("draws a single row without trouble", async () => {
    serve(() => json(200, list([PERCENT])));
    renderAdmin();
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.en.coupons.title });

    // The heading row and one row of figures.
    expect(within(await table()).getAllByRole("row")).toHaveLength(2);
  });

  it("draws a hundred without losing a column", async () => {
    const many = Array.from({ length: 100 }, (_, at) => ({
      ...PERCENT,
      id: `cpn_${String(at)}`,
      code: `CODE${String(at).padStart(3, "0")}`,
    }));
    serve(() => json(200, list(many)));
    renderAdmin();
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.en.coupons.title });

    const rows = within(await table()).getAllByRole("row");
    expect(rows).toHaveLength(101);
    // Every row has the same number of cells as there are headings: one
    // short row is how a table starts leaning.
    const headings = within(await table()).getAllByRole("columnheader").length;
    for (const row of rows.slice(1)) {
      expect(within(row).getAllByRole("cell")).toHaveLength(headings);
    }
  });

  it("holds its shape under a code far longer than the column", async () => {
    const long = { ...PERCENT, code: "BLACKFRIDAY-EXTENDED-SECOND-WEEK-2027" };
    serve(() => json(200, list([long])));
    renderAdmin();
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.en.coupons.title });

    const firstRow = within(await table()).getAllByRole("row")[1]!;
    expect(within(firstRow).getAllByRole("cell")).toHaveLength(7);
    expect(firstRow).toHaveTextContent("BLACKFRIDAY-EXTENDED-SECOND-WEEK-2027");
  });
});

describe("what each row says", () => {
  it("tells a percentage from an amount", async () => {
    serve(() => json(200, list()));
    renderAdmin();
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.en.coupons.title });

    const rows = within(await table()).getAllByRole("row");
    expect(within(rows[1]!).getAllByRole("cell")[1]).toHaveTextContent("10%");
    // The fixed-amount one shows money, not a percentage.
    expect(within(rows[2]!).getAllByRole("cell")[1]).toHaveTextContent("500");
  });

  it("shows a use count against its limit, and a bare count without one", async () => {
    serve(() => json(200, list()));
    renderAdmin();
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.en.coupons.title });

    const rows = within(await table()).getAllByRole("row");
    expect(within(rows[1]!).getAllByRole("cell")[3]).toHaveTextContent("12");
    expect(within(rows[1]!).getAllByRole("cell")[3]).toHaveTextContent("50");
    expect(within(rows[2]!).getAllByRole("cell")[3]).toHaveTextContent("0");
  });

  it("says when a code has no end date", async () => {
    serve(() => json(200, list([AMOUNT])));
    renderAdmin();
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.en.coupons.title });

    const firstRow = within(await table()).getAllByRole("row")[1]!;
    expect(within(firstRow).getAllByRole("cell")[4]).toHaveTextContent(
      ADMIN_WORDS.en.coupons.noEndDate,
    );
  });
});

describe("turning one off", () => {
  it("sends the switch to the server and never offers to delete", async () => {
    const user = userEvent.setup();
    const asked = serve((_url, init) =>
      (init?.method ?? "GET") === "GET"
        ? json(200, list())
        : json(200, { ...PERCENT, isActive: false }),
    );
    renderAdmin();
    await screen.findByRole("heading", { level: 1, name: ADMIN_WORDS.en.coupons.title });

    // A code is part of the record of what a student was charged, so there
    // is no delete anywhere on this page.
    expect(screen.queryByRole("button", { name: /delete|remove/i })).toBeNull();

    const firstRow = within(await table()).getAllByRole("row")[1]!;
    await user.click(within(firstRow).getByRole("switch"));

    await waitFor(() => {
      expect(asked.some((call) => call.method === "PATCH")).toBe(true);
    });
    expect(asked.find((call) => call.method === "PATCH")?.body).toEqual({ isActive: false });
  });
});
