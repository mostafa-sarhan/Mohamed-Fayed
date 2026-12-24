import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminRefreshState } from "../src/features/admin/admin.api";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AdminApp } from "../src/pages/admin/AdminApp";
import { resetRefreshState } from "../src/lib/api";

/**
 * Where students reach the owner, and whether they may join at all.
 *
 * The part worth testing is what the form refuses and how clearly it says
 * so: the seed leaves a row per platform with no address, and an owner who
 * cannot save because of something they never typed is the failure to avoid.
 */

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const OWNER = {
  name: "Mohamed Fayed",
  email: "owner@example.com",
  passwordChangedAt: "2026-12-20T10:00:00.000Z",
  totpEnabledAt: "2026-12-20T10:05:00.000Z",
  recoveryCodesLeft: 10,
};

const SETTINGS = {
  whatsappNumber: null,
  supportEmail: null,
  instapayHandle: null,
  replyTime: null,
  isRegistrationOpen: true,
  isCardPaymentOn: true,
  isInstapayOn: true,
  // No address given, which is the state most owners start in.
  address: { en: "", ar: "" },
  // As the seed leaves them: one row per platform, no address yet.
  socials: [
    { platform: "INSTAGRAM", url: "", isVisible: true },
    { platform: "TIKTOK", url: "", isVisible: true },
  ],
};

const SITE = { savedAt: null, home: {}, settings: SETTINGS };

function serve(handler?: (url: string, init?: RequestInit) => Response | undefined) {
  const calls: { url: string; method: string; body: unknown }[] = [];

  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ url, method: init?.method ?? "GET", body });

      const given = handler?.(url, init);
      if (given !== undefined) return Promise.resolve(given);

      if (url.endsWith("/account/sessions")) return Promise.resolve(json(200, { sessions: [] }));
      if (url.includes("/admin/site")) return Promise.resolve(json(200, SITE));
      if (url.includes("/pricing")) {
        return Promise.resolve(
          json(200, { priceCents: 600000, offerPriceCents: null, offerSeats: null, offerIsOn: false, seatsTaken: 0 }),
        );
      }
      return Promise.resolve(json(200, OWNER));
    }),
  );

  return calls;
}

function renderSettings() {
  return render(
    <MemoryRouter initialEntries={["/admin/settings"]}>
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

describe("the contact details", () => {
  it("shows an address that has not been set as an empty box", async () => {
    serve();
    renderSettings();

    const instagram = await screen.findByLabelText("Instagram");
    expect(instagram).toHaveValue("");
  });

  it("saves a page the owner has not touched", async () => {
    // The rows with no address must not be carried into the save and then
    // refused: nothing the owner typed is wrong.
    const calls = serve((url, init) =>
      url.includes("/admin/site/settings") && init?.method === "PUT"
        ? json(200, SETTINGS)
        : undefined,
    );
    renderSettings();

    await screen.findByLabelText("Instagram");
    await userEvent.click(screen.getByRole("button", { name: "Save contact details" }));

    await waitFor(() => {
      expect(screen.getByText("Saved.")).toBeInTheDocument();
    });
    const put = calls.find((c) => c.method === "PUT" && c.url.includes("settings"));
    expect((put?.body as { socials: unknown[] }).socials).toEqual([]);
  });

  it("is not stopped by a row it has no box for", async () => {
    const socials = [
      { platform: "WHATSAPP", url: "#", isVisible: true },
      { platform: "TIKTOK", url: "https://www.tiktok.com/@a", isVisible: true },
    ];
    const calls = serve((url, init) =>
      url.includes("/admin/site/settings") && init?.method === "PUT"
        ? json(200, SETTINGS)
        : url.includes("/admin/site")
          ? json(200, { ...SITE, settings: { ...SETTINGS, socials } })
          : undefined,
    );
    renderSettings();
    await userEvent.type(await screen.findByLabelText("WhatsApp number"), "010 1234 5678");
    await userEvent.click(screen.getByRole("button", { name: "Save contact details" }));

    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PUT")?.body).toMatchObject({
      whatsappNumber: "+201012345678",
      socials: [{ platform: "TIKTOK", url: "https://www.tiktok.com/@a" }],
    });
  });

  it("asks for a number when it is given a link", async () => {
    const calls = serve();
    renderSettings();
    await userEvent.type(await screen.findByLabelText("WhatsApp number"), "https://");
    await userEvent.click(screen.getByRole("button", { name: "Save contact details" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/WhatsApp number/);
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });

  it("refuses an http link and names the platform", async () => {
    const calls = serve();
    renderSettings();

    await userEvent.type(await screen.findByLabelText("TikTok"), "http://tiktok.com/@a");
    await userEvent.click(screen.getByRole("button", { name: "Save contact details" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/TikTok/);
    expect(alert).toHaveTextContent(/https/);
    // Nothing was sent: the owner is told before the round trip.
    expect(calls.some((c) => c.method === "PUT" && c.url.includes("settings"))).toBe(false);
  });

  it("sends what the owner typed", async () => {
    const calls = serve((url, init) =>
      url.includes("/admin/site/settings") && init?.method === "PUT"
        ? json(200, SETTINGS)
        : undefined,
    );
    renderSettings();

    await userEvent.type(await screen.findByLabelText("WhatsApp number"), "+201012345678");
    await userEvent.type(screen.getByLabelText("Support email"), "hello@example.com");
    await userEvent.type(screen.getByLabelText("InstaPay address"), "fayed@instapay");
    await userEvent.selectOptions(screen.getByLabelText("What you usually reply in"), "FEW_HOURS");
    await userEvent.type(screen.getByLabelText("Instagram"), "https://instagram.com/a");
    await userEvent.click(screen.getByRole("button", { name: "Save contact details" }));

    await waitFor(() => {
      expect(screen.getByText("Saved.")).toBeInTheDocument();
    });
    const put = calls.find((c) => c.method === "PUT" && c.url.includes("settings"))?.body;
    expect(put).toMatchObject({
      whatsappNumber: "+201012345678",
      supportEmail: "hello@example.com",
      instapayHandle: "fayed@instapay",
      replyTime: "FEW_HOURS",
      socials: [{ platform: "INSTAGRAM", url: "https://instagram.com/a" }],
    });
  });

  it("clears an address rather than saving an empty one", async () => {
    const calls = serve((url, init) =>
      url.includes("/admin/site/settings") && init?.method === "PUT"
        ? json(200, SETTINGS)
        : undefined,
    );
    renderSettings();

    const instagram = await screen.findByLabelText("Instagram");
    await userEvent.type(instagram, "https://instagram.com/a");
    await userEvent.clear(instagram);
    await userEvent.click(screen.getByRole("button", { name: "Save contact details" }));

    await waitFor(() => {
      expect(screen.getByText("Saved.")).toBeInTheDocument();
    });
    expect(
      (calls.find((c) => c.method === "PUT" && c.url.includes("settings"))?.body as {
        socials: unknown[];
      }).socials,
    ).toEqual([]);
  });

  it("warns when there would be no way to pay at all", async () => {
    serve();
    renderSettings();

    await screen.findByLabelText("Instagram");
    await userEvent.click(screen.getByRole("switch", { name: "Card payment" }));
    await userEvent.click(screen.getByRole("switch", { name: "InstaPay" }));

    expect(await screen.findByText(/no way to pay/i)).toBeInTheDocument();
  });

  it("lets the owner turn new sign-ups off", async () => {
    serve();
    renderSettings();

    await screen.findByLabelText("Instagram");
    const open = screen.getByRole("switch", { name: "New students can join" });
    expect(open).toHaveAttribute("aria-checked", "true");

    await userEvent.click(open);
    expect(open).toHaveAttribute("aria-checked", "false");
  });
});
