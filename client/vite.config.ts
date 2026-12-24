import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";
import { robotsTxt, shareHead, siteOrigin, sitemapXml, toEnglish } from "./scripts/share-head";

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

/**
 * The head a link preview reads, and the two files that point at it.
 *
 * The site is one page, and the apps that draw previews do not run it: what
 * they read is whatever `dist/index.html` already says. So the tags are
 * written in at build time, and the English page is a second copy of the
 * same built file with the English block in place of the Arabic one —
 * `dist/en.html`, which the hosting rule in `vercel.json` serves for `/en`
 * and everything under it. Everything else keeps getting `index.html`.
 *
 * No new package: it is a string swap on a file this build already wrote.
 *
 * `origin` is null on the development server, which has no public address.
 * The words still go in, so `npm run dev` serves what it serves today; the
 * tags that would have to name a host are the ones left out.
 */
function shareTags(origin: string | null): Plugin {
  // index.html's own indentation, so the block lands inside the head rather
  // than in front of it.
  const CLOSING_HEAD = "  </head>";
  let outDir = "dist";

  return {
    name: "share-tags",

    configResolved(config) {
      outDir = join(config.root, config.build.outDir);
    },

    transformIndexHtml: {
      // Before Vite adds the bundle's own script and stylesheet, so the block
      // is one unbroken run of text that the English copy can swap out whole.
      order: "pre",
      handler(html) {
        if (!html.includes(CLOSING_HEAD)) {
          throw new Error(
            `index.html has no ${CLOSING_HEAD.trim()} at the indentation this plugin expects, ` +
              "so the link-preview tags have nowhere to go.",
          );
        }
        return html.replace(CLOSING_HEAD, `${shareHead("ar", origin)}${CLOSING_HEAD}`);
      },
    },

    /*
     * After every file of the build is on disk, so dist/index.html is the
     * finished page.
     *
     * writeBundle rather than closeBundle: Vite calls closeBundle on the dev
     * server too, when it shuts down, and this hook would then rewrite
     * whatever dist/ happened to be left from an earlier build — using the
     * dev server's addressless block, which is the first half of the one in
     * that file. Half an English page, written by `npm run dev`.
     */
    writeBundle() {
      const index = join(outDir, "index.html");
      const html = readFileSync(index, "utf8");

      writeFileSync(join(outDir, "en.html"), toEnglish(html, origin), "utf8");

      if (origin !== null) {
        writeFileSync(join(outDir, "robots.txt"), robotsTxt(origin), "utf8");
        writeFileSync(join(outDir, "sitemap.xml"), sitemapXml(origin), "utf8");
      }
    },
  };
}

// npm runs its scripts from the package root, so this is always client/.
const ENV_DIR = process.cwd();

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, ENV_DIR, "VITE_");

  /*
   * A build must know the address it is being built for; the dev server must
   * not pretend to have one. siteOrigin() throws a sentence naming the
   * setting, so a production build stops here rather than shipping a preview
   * with half an address in it.
   */
  const origin = command === "build" ? siteOrigin(env.VITE_SITE_URL) : null;

  return {
    plugins: [react(), shareTags(origin)],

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
