import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const API_TARGET = process.env.VITE_API_PROXY_TARGET ?? "http://localhost:4000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // In dev the client calls /api on its own origin, so cookies stay first-party.
    proxy: {
      "/api": { target: API_TARGET, changeOrigin: true },
    },
  },
});
