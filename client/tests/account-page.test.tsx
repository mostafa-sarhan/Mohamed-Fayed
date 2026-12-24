import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { AccountPage } from "../src/pages/AccountPage";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";

/** The account page as a student sees it, enrolled and not. */

const USER = {
  id: "u1",
  name: "Nour Hassan",
  email: "student@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: true,
  isEnrolled: true,
};

const OUTLINE = {
  course: { id: "c1", title: "Making commercials with AI", subtitle: null },
  modules: [],
  progressPercent: 40,
  lessonsTotal: 10,
  lessonsCompleted: 4,
  resumeLessonId: "l5",
};

const PAYMENT = {
  id: "p1",
  courseTitle: "Making commercials with AI",
  amountCents: 400_000,
  currency: "EGP",
  provider: "CARD",
  paidAt: "2026-12-23T10:00:00.000Z",
};

function mockServer({
  user = USER,
  payments = [] as (typeof PAYMENT)[],
} = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const json = (value: unknown, status = 200) =>
        Promise.resolve(
          new Response(JSON.stringify(value), {
            status,
            headers: { "Content-Type": "application/json" },
          }),
        );

      if (url.endsWith("/auth/me")) return json(user);
      if (url.endsWith("/auth/payments")) return json({ payments });
      if (url.endsWith("/auth/devices")) return json([]);
      if (url.endsWith("/learn/course")) return json(OUTLINE);
      return json({ error: { code: "NOT_FOUND", message: "no" } }, 404);
    }),
  );
}

function renderAccount(lang: "en" | "ar" = "en") {
  return render(
    <MemoryRouter initialEntries={[`/${lang}/account`]}>
      <WithLanguage lang={lang}>
        {/* The look switch on this page is the real one, so the page needs
            the real provider around it. */}
        <ThemeProvider>
          <AuthProvider>
            <Routes>
              <Route path="/:lang/account" element={<AccountPage />} />
            </Routes>
          </AuthProvider>
        </ThemeProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  resetRefreshState();
  mockServer();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("who the account belongs to", () => {
  it("names it by its email address", async () => {
    renderAccount();
    expect(await screen.findByText("student@example.com")).toBeInTheDocument();
  });

  it("never shows the student's name, even when the account has one", async () => {
    // The rule for every student-facing screen: an icon and the address, and
    // nothing else. This account deliberately has a name on it.
    const { container } = renderAccount();
    await screen.findByText("student@example.com");

    expect(container.textContent).not.toContain("Nour");
    expect(container.textContent).not.toContain("Hassan");
    expect(container.textContent).not.toContain("NH");
  });

  it("says when the address has been confirmed", async () => {
    renderAccount();
    expect(await screen.findByText("Email confirmed")).toBeInTheDocument();
  });

  it("says when it has not", async () => {
    mockServer({ user: { ...USER, emailVerified: false } });
    renderAccount();
    expect(await screen.findByText("Email not confirmed")).toBeInTheDocument();
  });
});

describe("carrying on with the course", () => {
  it("offers the way back in, with how far through they are", async () => {
    renderAccount();

    await waitFor(() => {
      expect(screen.getByText("4 of 10 lessons")).toBeInTheDocument();
    });
    expect(screen.getByText("40%")).toBeInTheDocument();

    const carryOn = screen.getAllByRole("link", { name: /Continue the lesson/ });
    expect(carryOn[0]).toHaveAttribute("href", "/en/learn");
  });

  it("offers the course instead to somebody who has not bought it", async () => {
    mockServer({ user: { ...USER, isEnrolled: false } });
    renderAccount();

    expect(await screen.findByText("You do not have the course yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Join the course" })).toHaveAttribute(
      "href",
      "/en/account",
    );
    expect(screen.queryByRole("link", { name: /Continue the lesson/ })).toBeNull();
  });

  it("asks for nothing from the course when there is no course to ask about", async () => {
    mockServer({ user: { ...USER, isEnrolled: false } });
    renderAccount();
    await screen.findByText("You do not have the course yet.");

    // The card that fetches the outline is only mounted for somebody who has
    // the course, so nobody else makes that request at all.
    const calls = (globalThis.fetch as unknown as { mock: { calls: [RequestInfo | URL][] } }).mock
      .calls;
    const urls = calls.map(([input]) =>
      typeof input === "string" ? input : input instanceof URL ? input.href : input.url,
    );
    expect(urls.some((url) => url.endsWith("/learn/course"))).toBe(false);
  });
});

describe("payments", () => {
  it("lists what was paid, when and how", async () => {
    mockServer({ payments: [PAYMENT] });
    renderAccount();

    expect(await screen.findByText("Payments")).toBeInTheDocument();
    expect(screen.getByText(/Bank card, 23 December 2026/)).toBeInTheDocument();
    expect(screen.getByText("EGP 4,000")).toBeInTheDocument();
  });

  it("says nothing at all when there is nothing to say", async () => {
    renderAccount();
    await screen.findByText("student@example.com");

    // An empty "Payments" heading on the page of somebody who was given the
    // course reads as a receipt that went missing.
    expect(screen.queryByText("Payments")).toBeNull();
  });

  it("keeps the rest of the page when that request fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : (input as Request).url;
        const json = (value: unknown, status = 200) =>
          Promise.resolve(
            new Response(JSON.stringify(value), {
              status,
              headers: { "Content-Type": "application/json" },
            }),
          );
        if (url.endsWith("/auth/me")) return json(USER);
        if (url.endsWith("/auth/payments")) return Promise.reject(new Error("offline"));
        if (url.endsWith("/auth/devices")) return json([]);
        if (url.endsWith("/learn/course")) return json(OUTLINE);
        return json({}, 404);
      }),
    );

    renderAccount();

    // Payments is a small, optional part of a page the student needs for
    // their password, their devices and the way back into the course.
    expect(await screen.findByText("student@example.com")).toBeInTheDocument();
    expect(screen.getByText("Sign-in")).toBeInTheDocument();
  });
});

describe("the rest of the page", () => {
  it("offers language, look, devices and a way out", async () => {
    renderAccount();
    await screen.findByText("student@example.com");

    expect(screen.getByText("Language and look")).toBeInTheDocument();
    expect(screen.getByText("Devices")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });

  it("is in Arabic on the Arabic page", async () => {
    mockServer();
    renderAccount("ar");

    expect(await screen.findByRole("heading", { name: "حسابك.", level: 1 })).toBeInTheDocument();
    // The address itself is never translated, and never reversed.
    expect(screen.getByText("student@example.com")).toBeInTheDocument();
  });
});
