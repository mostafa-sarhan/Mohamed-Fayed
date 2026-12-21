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
    env: {
      // A shape-correct stand-in. Nothing in the suite talks to Google.
      VITE_GOOGLE_CLIENT_ID: "test-client-id.apps.googleusercontent.com",
    },
  },
});
