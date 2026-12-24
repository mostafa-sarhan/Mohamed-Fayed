import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import type { PaymentList, PaymentRow } from "../src/features/admin/overview.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";

/**
 * The payments list.
 *
 * Like the students list it is driven by the address bar, so most of this is
 * about the URL. The rest is about the one thing the owner does here: saying
 * whether an InstaPay transfer has arrived.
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

const PAID: PaymentRow = {
  id: "pay_1",
  studentId: "stu_1",
  name: "First Student",
  email: "first.student@example.com",
  amountCents: 250_000,
  currency: "EGP",
  provider: "INSTAPAY",
  couponCode: "TESTCODE",
  orderNumber: 1052,
  reference: "AB12CD",
  at: "2026-12-23T09:00:00.000Z",
  status: "PAID",
};

const WAITING: PaymentRow = {
  ...PAID,
  id: "pay_2",
  studentId: "stu_2",
  name: "Second Student",
  email: "second.student@example.com",
  provider: "XPAY",
  couponCode: null,
  reference: null,
  status: "PENDING",
};

const list = (payments: PaymentRow[] = [PAID, WAITING], extra: Partial<PaymentList> = {}): PaymentList => ({
  payments,
  total: payments.length,
  page: 1,
  pageSize: 25,
  counts: { all: 2, pending: 1, paid: 1, failed: 0 },
  month: { takenCents: 250_000, count: 1, currency: "EGP" },
  ...extra,
});

type Handler = (url: string) => Response | Promise<Response>;

function serve(handler: Handler) {
  const asked: string[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = urlOf(input);
      if (url.endsWith("/account/sessions")) return json(200, { sessions: [] });
      if (url.includes("/admin/payments")) {
        asked.push(url);
        return await handler(url);
      }
      return json(200, OWNER);
    }),
  );

  return asked;
}

let search = "";

function Here() {
  const location = useLocation();
  search = location.search;
  return null;
}

function renderAdmin(entry = "/admin/payments") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <ThemeProvider>
        <Here />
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

describe("the payments list", () => {
  it("shows the rows, the month's total and the counts", async () => {
    serve(() => json(200, list()));
    renderAdmin();

    await screen.findByRole("heading", { level: 1, name: "Payments" });
    await screen.findByText("EGP 2,500 in December, from 1 payment.");

    // Table and cards are both in the document, so each row is found twice.
    expect(screen.getAllByText("first.student@example.com")).toHaveLength(2);
    expect(screen.getAllByText("EGP 2,500")).not.toHaveLength(0);
    expect(screen.getByRole("tab", { name: /All/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /Paid/ })).toBeInTheDocument();
  });

  it("writes the tab into the address and asks the server for it", async () => {
    const user = userEvent.setup();
    const asked = serve(() => json(200, list()));
    renderAdmin();

    await screen.findByRole("heading", { level: 1, name: "Payments" });
    await user.click(screen.getByRole("tab", { name: /Waiting/ }));

    await waitFor(() => {
      expect(search).toBe("?tab=pending");
    });
    expect(asked.at(-1)).toContain("tab=pending");
  });

  it("waits for the typing to stop before it searches", async () => {
    const user = userEvent.setup();
    const asked = serve(() => json(200, list()));
    renderAdmin();

    await screen.findByRole("heading", { level: 1, name: "Payments" });
    await user.type(screen.getByRole("searchbox"), "sara");

    await waitFor(() => {
      expect(search).toBe("?q=sara");
    });

    // Four keystrokes, one request: the pause did its job.
    await waitFor(() => {
      expect(asked.filter((url) => url.includes("q="))).toHaveLength(1);
    });
  });

  it("opens the student the payment belongs to", async () => {
    serve(() => json(200, list([PAID])));
    renderAdmin();

    const [link] = await screen.findAllByRole("link", { name: "Open first.student@example.com" });
    expect(link).toHaveAttribute("href", "/admin/students/stu_1");
  });

  it("says where the money came from, and under which coupon", async () => {
    serve(() => json(200, list([PAID])));
    renderAdmin();

    await screen.findAllByText("first.student@example.com");
    expect(screen.getAllByText("InstaPay").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/TESTCODE/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Paid").length).toBeGreaterThan(0);
  });

  it("offers the two answers only on a transfer that is waiting", async () => {
    // A card settles itself, and a paid transfer has been answered.
    serve(() => json(200, list([PAID, WAITING])));
    renderAdmin();
    await screen.findAllByText("second.student@example.com");
    expect(screen.queryByRole("button", { name: /^Open the course for/ })).toBeNull();
  });

  const TRANSFER: PaymentRow = { ...WAITING, provider: "INSTAPAY", orderNumber: 1053 };

  /** The page with one transfer on it, and what was sent about it. */
  async function withTransfer(answer: () => Response) {
    const sent: { url: string; body: unknown }[] = [];
    serve(() => json(200, list([TRANSFER])));
    const underneath = globalThis.fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (init?.method === "POST") {
          sent.push({ url: urlOf(input), body: JSON.parse(init.body as string) as unknown });
          return Promise.resolve(answer());
        }
        return underneath(input, init);
      }),
    );
    renderAdmin();
    await screen.findAllByText("1053");
    return sent;
  }

  it("opens the course once the owner says the money is there", async () => {
    const sent = await withTransfer(() => json(200, { status: "PAID", changed: true }));
    await userEvent.click(screen.getAllByRole("button", { name: /^Open the course for/ })[0]!);

    // Asked once more, with what he has to compare in front of him.
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("EGP 2,500");
    expect(dialog).toHaveTextContent("1053");
    expect(sent).toHaveLength(0);

    await userEvent.click(within(dialog).getByRole("button", { name: "Yes, open the course" }));
    expect(await screen.findByText(/^The course is open for second/)).toBeInTheDocument();
    expect(sent).toEqual([
      { url: expect.stringContaining("/payments/pay_2/approve") as string, body: { reference: null } },
    ]);
  });

  it("will not refuse one without a reason for the student", async () => {
    const sent = await withTransfer(() => json(200, { status: "FAILED", changed: true }));
    await userEvent.click(screen.getAllByRole("button", { name: /was not received$/ })[0]!);
    const dialog = screen.getByRole("dialog");
    const box = within(dialog).getByRole("textbox");
    await userEvent.clear(box);
    expect(within(dialog).getByRole("button", { name: "Tell him" })).toBeDisabled();
    await userEvent.type(box, "Wrong amount.");
    await userEvent.click(within(dialog).getByRole("button", { name: "Tell him" }));
    await waitFor(() => expect(sent[0]?.body).toEqual({ reason: "Wrong amount." }));
  });

  it("says so when it was answered in another tab", async () => {
    await withTransfer(() => json(409, { error: { code: "ALREADY_REVIEWED", message: "" } }));
    await userEvent.click(screen.getAllByRole("button", { name: /^Open the course for/ })[0]!);
    await userEvent.click(screen.getByRole("button", { name: "Yes, open the course" }));
    expect(await screen.findByText("This one has already been dealt with.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says so when a search finds nothing", async () => {
    serve(() => json(200, list([], { total: 0, counts: { all: 0, pending: 0, paid: 0, failed: 0 } })));
    renderAdmin("/admin/payments?q=nobody");

    await screen.findByText("Nothing matches that.");
  });

  it("says so when there are no payments at all", async () => {
    serve(() => json(200, list([], { total: 0, counts: { all: 0, pending: 0, paid: 0, failed: 0 } })));
    renderAdmin();

    await screen.findByText("No payments yet. They show up here the moment one lands.");
  });

  it("pages, and offers another try when the server will not answer", async () => {
    const user = userEvent.setup();
    let asked = 0;
    serve(() => {
      asked += 1;
      if (asked === 1) return json(500, { error: { code: "SERVER_ERROR" } });
      return json(200, list([PAID], { total: 30 }));
    });
    renderAdmin();

    await user.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findAllByText("first.student@example.com");

    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(search).toBe("?page=2");
    });
  });
});
