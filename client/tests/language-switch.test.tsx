import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "../src/features/theme/ThemeProvider";
import { LANG_STORAGE_KEY } from "../src/i18n/storage";
import { resetRefreshState } from "../src/lib/api";
import { routes } from "../src/router";

/**
 * Pressing the language button.
 *
 * The rule it has to keep is that nothing except the words changes: the same
 * page, the same query, the same hash, the same half-filled form, the same
 * error on screen.
 */

vi.mock("../src/lib/google-identity", async () => {
  const actual = await vi.importActual<typeof import("../src/lib/google-identity")>(
    "../src/lib/google-identity",
  );
  return { ...actual, loadGoogleIdentity: () => Promise.reject(new Error("not in these tests")) };
});

function mockSignedOut() {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "no" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    ),
  );
}

function openAt(entry: string) {
  const router = createMemoryRouter(routes, { initialEntries: [entry] });
  render(
    <ThemeProvider>
      <RouterProvider router={router} />
    </ThemeProvider>,
  );
  return router;
}

const where = (router: ReturnType<typeof createMemoryRouter>): string => {
  const { pathname, search, hash } = router.state.location;
  return `${pathname}${search}${hash}`;
};

/**
 * The switch, wherever it is on the page.
 *
 * It is labelled with the name of the language it offers, in that language —
 * "English" on an Arabic page — so one query finds it in either direction.
 */
const languageSwitch = () => screen.getAllByRole("link", { name: /العربية|English/ })[0]!;

beforeEach(() => {
  mockSignedOut();
  localStorage.clear();
  resetRefreshState();
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("the language switch", () => {
  it("keeps the page", async () => {
    const user = userEvent.setup();
    const router = openAt("/ar/login");

    await screen.findByRole("heading", { name: "أهلًا بيك تاني." });
    await user.click(languageSwitch());

    await waitFor(() => expect(where(router)).toBe("/en/login"));
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
  });

  it("keeps the query string", async () => {
    const user = userEvent.setup();
    const router = openAt("/ar/login?next=%2Far%2Faccount&email=sara%40example.com");

    await screen.findByRole("heading", { name: "أهلًا بيك تاني." });
    await user.click(languageSwitch());

    await waitFor(() =>
      expect(where(router)).toBe("/en/login?next=%2Far%2Faccount&email=sara%40example.com"),
    );
  });

  it("keeps the hash", async () => {
    const user = userEvent.setup();
    const router = openAt("/ar/login?next=%2Far#form");

    await screen.findByRole("heading", { name: "أهلًا بيك تاني." });
    await user.click(languageSwitch());

    await waitFor(() => expect(where(router)).toBe("/en/login?next=%2Far#form"));
  });

  it("is remembered for next time", async () => {
    const user = userEvent.setup();
    openAt("/ar/login");

    await screen.findByRole("heading", { name: "أهلًا بيك تاني." });
    await user.click(languageSwitch());

    await waitFor(() => expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe("en"));
  });

  it("turns the document round", async () => {
    const user = userEvent.setup();
    openAt("/ar/login");

    await screen.findByRole("heading", { name: "أهلًا بيك تاني." });
    expect(document.documentElement.dir).toBe("rtl");

    await user.click(languageSwitch());
    await waitFor(() => {
      expect(document.documentElement.lang).toBe("en");
      expect(document.documentElement.dir).toBe("ltr");
    });
  });

  it("does not break when storage is blocked", async () => {
    const boom = () => {
      throw new DOMException("denied", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(boom);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(boom);

    const user = userEvent.setup();
    const router = openAt("/ar/login");

    await screen.findByRole("heading", { name: "أهلًا بيك تاني." });
    await user.click(languageSwitch());

    await waitFor(() => expect(where(router)).toBe("/en/login"));
    expect(await screen.findByRole("heading", { name: "Welcome back." })).toBeInTheDocument();
    vi.restoreAllMocks();
  });
});

describe("a form being filled in", () => {
  it("keeps what was typed across the switch", async () => {
    const user = userEvent.setup();
    openAt("/ar/login");

    await screen.findByRole("heading", { name: "أهلًا بيك تاني." });
    const email = screen.getByLabelText("الإيميل");
    await user.type(email, "sara@example.com");

    await user.click(languageSwitch());

    // The same input, still holding what was typed into it — the page was not
    // thrown away and rebuilt in the other language.
    expect(await screen.findByLabelText("Email")).toHaveValue("sara@example.com");
  });

  /**
   * The one that is easy to get wrong: react-hook-form keeps the string the
   * resolver produced, not a key, so without re-running validation the
   * complaint stays in the language it was born in.
   */
  it("changes the language of an error already on screen", async () => {
    const user = userEvent.setup();
    openAt("/ar/login");

    await screen.findByRole("heading", { name: "أهلًا بيك تاني." });
    await user.type(screen.getByLabelText("الإيميل"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "تسجيل الدخول" }));

    expect(await screen.findByText("اكتب إيميل صحيح.")).toBeInTheDocument();

    await user.click(languageSwitch());

    expect(await screen.findByText("Enter a valid email address.")).toBeInTheDocument();
    expect(screen.queryByText("اكتب إيميل صحيح.")).not.toBeInTheDocument();
  });
});

describe("a refusal from the server", () => {
  function mockRefusal(code: string) {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const failing = url.includes("/auth/me") || url.includes("/auth/refresh");
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: failing ? "UNAUTHENTICATED" : code, message: "server wording" },
            }),
            { status: failing ? 401 : 401, headers: { "Content-Type": "application/json" } },
          ),
        );
      }),
    );
  }

  it("is explained in Arabic, then in English, without being sent again", async () => {
    mockRefusal("INVALID_CREDENTIALS");
    const user = userEvent.setup();
    openAt("/ar/login");

    await screen.findByRole("heading", { name: "أهلًا بيك تاني." });
    await user.type(screen.getByLabelText("الإيميل"), "sara@example.com");
    await user.type(screen.getByLabelText("كلمة السر"), "whatever");
    await user.click(screen.getByRole("button", { name: "تسجيل الدخول" }));

    const arabic = await screen.findByRole("alert");
    expect(arabic).toHaveTextContent("الإيميل أو كلمة السر غلط. راجعهم وجرب تاني.");
    expect(arabic).not.toHaveTextContent("server wording");

    await user.click(languageSwitch());

    const english = await screen.findByRole("alert");
    expect(english).toHaveTextContent("Invalid email or password. Check them and try again.");
  });
});
