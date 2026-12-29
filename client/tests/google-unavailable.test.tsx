import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { en } from "../src/i18n/en";

/**
 * What a visitor gets when Google is configured and still does not work.
 *
 * The case this is really about: the live address may not yet be allowed for
 * the client id in Google's console, which is the owner's to fix and not the
 * site's. Until it is, the sign-in page must stay calm and the email way must
 * be the obvious one — not a dead button beside a live form.
 *
 * Its own file for the same reason as google-unconfigured: the client id is
 * decided when config/env.ts is first imported, so the modules are loaded
 * again rather than re-rendered.
 */

const CLIENT_ID = "test-client.apps.googleusercontent.com";

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetModules();
});

/** Mounts the button with a loader that behaves as `script` says. */
async function mount(script: "rejects" | "hangs") {
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", CLIENT_ID);
  vi.resetModules();

  const loader = await import("../src/lib/google-identity");
  vi.spyOn(loader, "preconnectGoogle").mockImplementation(() => undefined);
  vi.spyOn(loader, "loadGoogleIdentity").mockImplementation(() =>
    script === "rejects"
      ? Promise.reject(new Error("blocked"))
      : new Promise(() => undefined),
  );

  const { GoogleButton } = await import("../src/components/auth/GoogleButton");
  const { GSI_TIMEOUT_MS } = await import("../src/components/auth/GoogleButton");
  const { ThemeProvider } = await import("../src/features/theme/ThemeProvider");

  render(
    <ThemeProvider>
      <GoogleButton onCredential={() => undefined} />
      {/* Stands in for the email form that shares the page with it. */}
      <label htmlFor="email">{en.auth.fields.email}</label>
      <input id="email" />
    </ThemeProvider>,
  );

  return { GSI_TIMEOUT_MS };
}

describe("when Google's script will not load", () => {
  it("takes the button and its divider away", async () => {
    await mount("rejects");

    // The divider is an "or" between two ways in. With one way left it
    // separates nothing, so it goes too.
    await waitFor(() => {
      expect(screen.queryByText(en.auth.or)).not.toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /google/i })).toBeNull();
  });

  it("leaves the email way whole and usable", async () => {
    await mount("rejects");

    await waitFor(() => {
      expect(screen.queryByText(en.auth.or)).not.toBeInTheDocument();
    });
    // Not a degraded page: the email field is there and takes typing.
    expect(screen.getByLabelText(en.auth.fields.email)).toBeEnabled();
  });

  it("leaves no shimmer standing where the button was", async () => {
    await mount("rejects");

    await waitFor(() => {
      expect(document.querySelector("[data-gsi-slot]")).toBeNull();
    });
  });
});

describe("when Google's script never arrives", () => {
  it("gives up after the timeout rather than shimmering for ever", async () => {
    const { GSI_TIMEOUT_MS } = await mount("hangs");

    // Before the timeout the space is held, so nothing below it will jump
    // when the answer comes.
    expect(document.querySelector("[data-gsi-slot]")).not.toBeNull();

    await vi.advanceTimersByTimeAsync(GSI_TIMEOUT_MS + 100);

    await waitFor(() => {
      expect(document.querySelector("[data-gsi-slot]")).toBeNull();
    });
    expect(screen.queryByText(en.auth.or)).not.toBeInTheDocument();
    expect(screen.getByLabelText(en.auth.fields.email)).toBeEnabled();
  });
});
