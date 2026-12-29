import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * Separate from vite.config.ts on purpose: that file resolves .env and decides
 * the coming-soon flag for a real build. Here both are pinned, so the suite
 * does not depend on whatever happens to be in a developer's .env.
 */
export default defineConfig({
  plugins: [react()],
  define: {
    __COMING_SOON__: "false",
  },
  test: {
    environment: "jsdom",
    globals: false,
    setupFiles: ["./tests/setup/test-setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    restoreMocks: true,

    /*
     * Longer than the defaults, because the suite's slowest moment is not
     * any one test.
     *
     * Fifty-seven jsdom environments are built and torn down in a run, on
     * however many cores the machine has spare, and the effect is that a
     * render which settles in 40 ms alone can take well over a second while
     * six other files are mounting React trees. The symptom was a different
     * test failing about one run in three — `getBy` reaching the DOM a
     * moment before an awaited render had landed — and each one passed on
     * its own, which is the signature of a timing budget rather than a bug.
     *
     * This weakens nothing. No assertion changes and nothing is retried: a
     * test that is wrong still fails, and fails for the same reason. It is
     * only how long a wait is allowed to take before the wait itself is
     * called the failure.
     */
    testTimeout: 15_000,
    hookTimeout: 15_000,
    env: {
      // A shape-correct stand-in. Nothing in the suite talks to Google.
      VITE_GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
    },
  },
});
