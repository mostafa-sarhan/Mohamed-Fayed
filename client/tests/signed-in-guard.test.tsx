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
    // The hash as well as the path: where a visitor lands is now a section of
    // the course page, and a probe that printed only the path would pass
    // whether or not they arrived at the price.
    const { pathname, hash, state } = useLocation() as {
      pathname: string;
      hash: string;
      state: unknown;
    };
    return <p>{`${pathname}${hash} ${JSON.stringify(state)}`}</p>;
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
    open("/ar/register?next=%2Far%2Fdevices", { emailVerified: false });
    expect(await screen.findByText('/ar/confirm-email {"next":"/ar/devices"}')).toBeVisible();
  });

  it("goes to the course when they have it", async () => {
    open("/ar/login", { isEnrolled: true });
    expect(await screen.findByText("/ar/learn null")).toBeVisible();
  });

  it("goes to the price when they do not", async () => {
    // The same `afterSignIn` the forms use, so this guard cannot drift from
    // them: a signed-in visitor on a sign-in page lands where somebody who
    // has just signed in lands, which is the payment section.
    open("/ar/login");
    expect(await screen.findByText("/ar/course#pay null")).toBeVisible();
  });

  it("does not go round in a circle", async () => {
    open("/ar/login?next=%2Far%2Flogin");
    expect(await screen.findByText("/ar null")).toBeVisible();
  });
});
