import type { HomeContent } from "../../src/features/home/content.types";
import { drawHome } from "../../src/features/home/draw-home";
import { pageWords } from "../../src/features/home/page-words";
import type { SavedHome } from "../../src/features/home/site.api";
import type { Lang } from "../../src/i18n/lang";
import starting from "./starting-home.json";

/** What the server sends for a site nobody has saved yet. */
export const HOME = starting as unknown as SavedHome;

/** The same, as the page draws it. */
export function homeContent(lang: Lang): HomeContent {
  return drawHome(pageWords(lang), HOME, lang);
}

/** `GET /api/site`, for a test that renders the home page. */
export function siteResponse(settings: object = {}): Response {
  return new Response(JSON.stringify({ home: HOME, settings: { socials: [], ...settings }, savedAt: null }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
