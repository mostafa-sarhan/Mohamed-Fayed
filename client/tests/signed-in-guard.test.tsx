import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../src/features/auth/AuthProvider";
import { RedirectIfAuthenticated } from "../src/features/auth/RedirectIfAuthenticated";
import { resetRefreshState } from "../src/lib/api";
import { WithLanguage } from "./helpers/i18n";

/** The guard has to agree with the pages behind it about where people go. */

const USER = {
  id: "u1",
  name: null,
  email: "student@example.com",
  avatarUrl: null,
  role: "STUDENT",
  emailVerified: true,
  isEnrolled: false,
};

function open(address: string, user: Partial<typeof USER> = {}) {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ ...USER, ...user }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    ),
  );

  function Where() {
    const { pathname, state } = useLocation() as { pathname: string; state: unknown };
    return <p>{`${pathname} ${JSON.stringify(state)}`}</p>;
  }

  render(
    <MemoryRouter initialEntries={[address]}>
      <WithLanguage lang="ar">
        <AuthProvider>
          <Routes>
            <Route element={<RedirectIfAuthenticated />}>
              <Route path="/ar/login" element={<p>form</p>} />
              <Route path="/ar/register" element={<p>form</p>} />
            </Route>
            <Route path="*" element={<Where />} />
          </Routes>
        </AuthProvider>
      </WithLanguage>
    </MemoryRouter>,
  );
}

beforeEach(() => resetRefreshState());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("somebody signed in, on a page for signing in", () => {
  it("goes to confirm a new address, and keeps where they were going", async () => {
    open("/ar/register?next=%2Far%2Faccount", { emailVerified: false });
    expect(await screen.findByText('/ar/confirm-email {"next":"/ar/account"}')).toBeVisible();
  });

  it("goes to the course when they have it", async () => {
    open("/ar/login", { isEnrolled: true });
    expect(await screen.findByText("/ar/learn null")).toBeVisible();
  });

  it("goes to their account when they do not", async () => {
    open("/ar/login");
    expect(await screen.findByText("/ar/account null")).toBeVisible();
  });

  it("does not go round in a circle", async () => {
    open("/ar/login?next=%2Far%2Flogin");
    expect(await screen.findByText("/ar null")).toBeVisible();
  });
});
