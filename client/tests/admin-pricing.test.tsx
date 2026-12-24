import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import { couponState, type Coupon } from "../src/features/admin/pricing.api";
import { previewOf } from "../src/features/admin/coupon-preview";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";
import { isOverview, QUIET_OVERVIEW } from "./helpers/overview";

/**
 * The owner's price card and coupons page.
 *
 * The thing worth testing on this screen is not that a form submits — it is
 * that the figures shown are the server's and not the page's own idea of
 * them, and that nothing here can delete a coupon.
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

const LAUNCH = {
  priceCents: 400_000,
  fullPriceCents: 600_000,
  currency: "EGP",
  offerIsRunning: true,
  seatsLeft: 38,
  seatsTotal: 50,
  isEnrollmentOpen: true,
};

const COUPON: Coupon = {
  id: "cpn_1",
  code: "LAUNCH10",
  percentOff: 10,
  amountCents: null,
  maxUses: 50,
  endsAt: "2027-01-31T21:59:59.999Z",
  isActive: true,
  uses: 12,
  payCents: 360_000,
  createdAt: "2026-12-20T10:00:00.000Z",
};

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

/** A signed-in owner, the launch offer, and one coupon. */
const base =
  (handler?: Handler): Handler =>
  (url, init) => {
    if (handler) {
      const answer = handler(url, init);
      if (answer !== undefined) return answer;
    }
    if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
    if (isOverview(url)) return json(200, QUIET_OVERVIEW);
    if (url.includes("/admin/pricing")) return json(200, LAUNCH);
    if (url.includes("/admin/coupons")) {
      return json(200, { coupons: [COUPON], currentPriceCents: 400_000, currency: "EGP" });
    }
    return json(200, OWNER);
  };

function renderAdmin(entry: string) {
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
});

describe("the coupons page", () => {
  it("says what the discounts come off", async () => {
    serve(base());
    renderAdmin("/admin/coupons");

    expect(
      await screen.findByText(/Taken off the current price, EGP 4,000/),
    ).toBeInTheDocument();
  });

  /*
   * Two copies of every row are in the document: the table for a wide screen
   * and the stacked cards for a narrow one, each hidden from the other by a
   * media query. jsdom applies no media queries, so every lookup here has to
   * expect both — `getAllBy`, never `getBy`.
   */
  it("shows a coupon with what a student would pay", async () => {
    serve(base());
    renderAdmin("/admin/coupons");

    expect((await screen.findAllByText("LAUNCH10")).length).toBeGreaterThan(0);
    // The server works this out; the page only prints it.
    expect(screen.getAllByText(/EGP 3,600/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/10%/).length).toBeGreaterThan(0);
  });

  it("counts the uses against the limit", async () => {
    serve(base());
    renderAdmin("/admin/coupons");

    expect((await screen.findAllByText("12 of 50")).length).toBeGreaterThan(0);
  });

  it("switches one off without deleting it", async () => {
    const calls = serve(
      base((url, init) => {
        if (url.includes("/admin/coupons/") && init?.method === "PATCH") {
          return json(200, { ...COUPON, isActive: false });
        }
        return undefined as unknown as Response;
      }),
    );
    renderAdmin("/admin/coupons");

    const toggles = await screen.findAllByRole("switch", { name: /LAUNCH10/ });
    expect(toggles[0]).toHaveAttribute("aria-checked", "true");

    await userEvent.click(toggles[0]!);
    await waitFor(() => {
      for (const toggle of screen.getAllByRole("switch", { name: /LAUNCH10/ })) {
        expect(toggle).toHaveAttribute("aria-checked", "false");
      }
    });

    // A PATCH, and no DELETE anywhere. A coupon explains a payment.
    expect(calls.some((c) => c.method === "PATCH")).toBe(true);
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("offers no way to delete one", async () => {
    serve(base());
    renderAdmin("/admin/coupons");
    await screen.findAllByText("LAUNCH10");

    for (const name of [/delete/i, /remove/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });

  it("says so plainly when there are none", async () => {
    serve(
      base((url) =>
        url.includes("/admin/coupons")
          ? json(200, { coupons: [], currentPriceCents: 400_000, currency: "EGP" })
          : (undefined as unknown as Response),
      ),
    );
    renderAdmin("/admin/coupons");

    expect(await screen.findByText(/No coupons yet/)).toBeInTheDocument();
  });

  it("does not come down when the answer is the wrong shape", async () => {
    // A proxy's error page, a route that moved. The page shows nothing
    // rather than taking the dashboard with it.
    serve(
      base((url) =>
        url.includes("/admin/coupons") ? json(200, { nothing: true }) : (undefined as unknown as Response),
      ),
    );
    renderAdmin("/admin/coupons");

    expect(await screen.findByRole("heading", { name: "Coupons" })).toBeInTheDocument();
  });
});

describe("the new coupon dialog", () => {
  async function openDialog() {
    serve(
      base((url, init) =>
        url.includes("/admin/coupons") && init?.method === "POST"
          ? json(201, COUPON)
          : (undefined as unknown as Response),
      ),
    );
    renderAdmin("/admin/coupons");

    await userEvent.click(await screen.findByRole("button", { name: "New coupon" }));
    return screen.getByRole("dialog");
  }

  it("previews what a student would pay, as the owner types", async () => {
    const dialog = await openDialog();

    // 10% is the starting value: 10% off the 4,000 being charged today.
    expect(
      await within(dialog).findByText(/A student pays EGP 3,600 instead of EGP 4,000/),
    ).toBeInTheDocument();
  });

  it("refuses a code that is not letters and digits", async () => {
    const dialog = await openDialog();

    await userEvent.type(within(dialog).getByLabelText("Code"), "half off!");
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the coupon" }));

    expect(
      await within(dialog).findByText(/3 to 20 letters and digits/),
    ).toBeInTheDocument();
  });

  it("refuses a percentage outside 1 to 99", async () => {
    const dialog = await openDialog();

    await userEvent.type(within(dialog).getByLabelText("Code"), "TRY");
    const percent = within(dialog).getByLabelText("Percent off");
    await userEvent.clear(percent);
    await userEvent.type(percent, "150");
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the coupon" }));

    expect(await within(dialog).findByText(/between 1 and 99/)).toBeInTheDocument();
  });

  it("sends the code in upper case, whatever was typed", async () => {
    serve(
      base((url, init) =>
        url.includes("/admin/coupons") && init?.method === "POST"
          ? json(201, COUPON)
          : (undefined as unknown as Response),
      ),
    );
    const calls = serve(
      base((url, init) =>
        url.includes("/admin/coupons") && init?.method === "POST"
          ? json(201, COUPON)
          : (undefined as unknown as Response),
      ),
    );
    renderAdmin("/admin/coupons");

    await userEvent.click(await screen.findByRole("button", { name: "New coupon" }));
    const dialog = screen.getByRole("dialog");

    await userEvent.type(within(dialog).getByLabelText("Code"), "launch20");
    await userEvent.click(within(dialog).getByRole("button", { name: "Make the coupon" }));

    await waitFor(() => {
      const post = calls.find((c) => c.method === "POST");
      expect((post?.body as { code?: string } | undefined)?.code).toBe("LAUNCH20");
    });
  });
});

describe("the price card", () => {
  it("shows what students actually pay, and how many places are left", async () => {
    serve(base());
    renderAdmin("/admin/settings");

    expect(
      await screen.findByText(/Students pay EGP 4,000 — 38 of 50 places left/),
    ).toBeInTheDocument();
  });

  it("says when the places are gone and the full price is back", async () => {
    // The owner should learn this here, not from a student.
    serve(
      base((url) =>
        url.includes("/admin/pricing")
          ? json(200, {
              ...LAUNCH,
              priceCents: 600_000,
              offerIsRunning: false,
              seatsLeft: 0,
            })
          : (undefined as unknown as Response),
      ),
    );
    renderAdmin("/admin/settings");

    expect(
      await screen.findByText(/places are gone, so students pay EGP 6,000 again/),
    ).toBeInTheDocument();
  });

  it("refuses an offer price that is not below the full price", async () => {
    serve(base());
    renderAdmin("/admin/settings");

    const offerPrice = await screen.findByLabelText(/Offer price/);
    await userEvent.clear(offerPrice);
    await userEvent.type(offerPrice, "7000");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText(/lower than the full price/)).toBeInTheDocument();
  });

  it("sends whole pounds, never piastres", async () => {
    const calls = serve(
      base((url, init) =>
        url.includes("/admin/pricing") && init?.method === "PUT"
          ? json(200, LAUNCH)
          : (undefined as unknown as Response),
      ),
    );
    renderAdmin("/admin/settings");

    await screen.findByLabelText(/Full price/);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      const put = calls.find((c) => c.method === "PUT");
      expect(put?.body).toMatchObject({
        pricePounds: 6000,
        offerPricePounds: 4000,
        offerSeats: 50,
        offerIsOn: true,
      });
    });
  });
});

describe("what the table calls a coupon", () => {
  const now = new Date("2026-12-24T12:00:00Z");

  it("active, while it is on, in date and has uses left", () => {
    expect(couponState(COUPON, now)).toBe("active");
  });

  it("paused, when it is switched off", () => {
    expect(couponState({ ...COUPON, isActive: false }, now)).toBe("paused");
  });

  it("ended, after its last day", () => {
    expect(couponState({ ...COUPON, endsAt: "2026-01-01T00:00:00.000Z" }, now)).toBe("ended");
  });

  it("used up, once the limit is reached", () => {
    expect(couponState({ ...COUPON, uses: 50 }, now)).toBe("used-up");
  });
});

describe("the dialog's preview and the server agree", () => {
  // The preview is a deliberate copy of three lines. These are the cases
  // where a careless copy would drift from the real quote.
  it("rounds up to a whole pound, as the server does", () => {
    expect(previewOf("percent", "10", "", 333_300)).toBe(300_000);
  });

  it("never reaches zero", () => {
    expect(previewOf("percent", "99", "", 400_000)).toBe(4_000);
    expect(previewOf("amount", "", "99999", 400_000)).toBe(100);
  });

  it("says nothing at all when the figure is not usable yet", () => {
    for (const percent of ["", "0", "100", "abc"]) {
      expect(previewOf("percent", percent, "", 400_000)).toBeNull();
    }
  });
});

describe("the switch, where it would do nothing", () => {
  const ENDED: Coupon = { ...COUPON, code: "ENDED", endsAt: "2026-01-01T00:00:00.000Z" };
  const USED_UP: Coupon = { ...COUPON, code: "USEDUP", uses: 50, maxUses: 50 };

  it("is not drawn for a coupon that has ended or been used up", async () => {
    // Turning one of those back on would leave it refusing every student
    // anyway: the date and the limit are checked on their own.
    serve(
      base((url) =>
        url.includes("/admin/coupons")
          ? json(200, {
              coupons: [ENDED, USED_UP, COUPON],
              currentPriceCents: 400_000,
              currency: "EGP",
            })
          : (undefined as unknown as Response),
      ),
    );
    renderAdmin("/admin/coupons");

    await screen.findAllByText("ENDED");
    expect(screen.queryAllByRole("switch", { name: /ENDED/ })).toHaveLength(0);
    expect(screen.queryAllByRole("switch", { name: /USEDUP/ })).toHaveLength(0);

    // The live one still has its switch.
    expect(screen.getAllByRole("switch", { name: /LAUNCH10/ }).length).toBeGreaterThan(0);
  });

  it("is drawn for one that is merely paused, so it can be turned back on", async () => {
    serve(
      base((url) =>
        url.includes("/admin/coupons")
          ? json(200, {
              coupons: [{ ...COUPON, code: "PAUSED", isActive: false }],
              currentPriceCents: 400_000,
              currency: "EGP",
            })
          : (undefined as unknown as Response),
      ),
    );
    renderAdmin("/admin/coupons");

    const toggles = await screen.findAllByRole("switch", { name: /PAUSED/ });
    expect(toggles[0]).toHaveAttribute("aria-checked", "false");
  });
});
