import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

/**
 * Whether this build serves the holding page on every route.
 *
 * Production is on by default: a deploy with no environment variable set must
 * not expose an unfinished site, so it takes an explicit "false" to launch.
 * Development is off by default, so `npm run dev` gives you the real site.
 *
 * Values are trimmed and case-insensitive: "FALSE", " false " and "false" all
 * launch the site.
 */
function comingSoon(command: "build" | "serve", raw: string | undefined): boolean {
  const value = (raw ?? "").trim().toLowerCase();
  return command === "serve" ? value === "true" : value !== "false";
}

// npm runs its scripts from the package root, so this is always client/.
const ENV_DIR = process.cwd();

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, ENV_DIR, "VITE_");

  return {
    plugins: [react()],

    // Resolved here, once, and inlined as a boolean literal, so the routes this
    // build does not use are dropped instead of shipped. src/config/env.ts is
    // where the app picks it up, and the only place that reads it.
    define: {
      __COMING_SOON__: JSON.stringify(comingSoon(command, env.VITE_COMING_SOON)),
    },

    server: {
      port: 5173,
      // Fail loudly instead of silently moving to 5174: a second dev server on
      // another port is how a stale one keeps serving old .env values.
      strictPort: true,
      // The client calls /api on its own origin in dev, so cookies stay first-party.
      proxy: {
        "/api": { target: "http://localhost:4000", changeOrigin: true },
      },
    },

    preview: {
      port: 4173,
      strictPort: true,
    },
  };
});
