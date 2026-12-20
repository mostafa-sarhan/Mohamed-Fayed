import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

/** "true", "TRUE" and " true " all count as on; anything else is off. */
function isOn(value: string | undefined): boolean {
  return (value ?? "").trim().toLowerCase() === "true";
}

// npm runs its scripts from the package root, so this is always client/.
const ENV_DIR = process.cwd();

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ENV_DIR, "VITE_");

  return {
    plugins: [react()],

    // The flag is resolved here, once, and inlined as a boolean literal, so the
    // routes the build does not use are dropped instead of shipped. Reading it
    // in the app instead would leave both the site and the holding page in
    // every bundle. src/config/env.ts is where the app picks it up.
    define: {
      __COMING_SOON__: JSON.stringify(isOn(env.VITE_COMING_SOON)),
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
