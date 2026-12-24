import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * What happens with no VITE_GOOGLE_CLIENT_ID set.
 *
 * Its own file because the answer is decided when config/env.ts is first
 * imported, so the modules have to be loaded again with a different
 * environment rather than re-rendered with a different prop.
 */

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function renderWithClientId(value: string) {
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", value);
  vi.resetModules();

  const loader = await import("../src/lib/google-identity");
  const load = vi.spyOn(loader, "loadGoogleIdentity");

  const { GoogleButton } = await import("../src/components/auth/GoogleButton");
  const { GOOGLE_CLIENT_ID } = await import("../src/config/env");
  // After resetModules the provider has to come from the same registry as the
  // component, or they hold two different React contexts and never meet.
  const { ThemeProvider } = await import("../src/features/theme/ThemeProvider");

  render(
    <ThemeProvider>
      <GoogleButton onCredential={() => undefined} />
    </ThemeProvider>,
  );

  return { load, clientId: GOOGLE_CLIENT_ID };
}

describe("with no client id configured", () => {
  it("shows neither the button nor the divider", async () => {
    const { clientId } = await renderWithClientId("");

    expect(clientId).toBeNull();
    expect(screen.queryByText("or with email")).not.toBeInTheDocument();
    expect(document.querySelector("[data-google-button]")).toBeNull();
  });

  it("does not fetch Google's script at all", async () => {
    const { load } = await renderWithClientId("");

    // Not merely hidden: a page with no Google button makes no request to
    // Google either.
    expect(load).not.toHaveBeenCalled();
    expect(document.querySelector('script[src*="accounts.google.com"]')).toBeNull();
  });

  it("treats whitespace as unset", async () => {
    const { clientId } = await renderWithClientId("   ");

    expect(clientId).toBeNull();
    expect(screen.queryByText("or with email")).not.toBeInTheDocument();
  });
});
