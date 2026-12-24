import { apiRequest } from "../../lib/api";
import type { PublicOutline, Quote } from "./course.types";

/**
 * The course page's two calls, and the addresses its player hands to the
 * browser.
 *
 * Both calls are open to anybody. That is the whole shape of this page: a
 * visitor reads all of it, watches the free lessons and tries a coupon
 * without an account, and nothing here has a session to carry.
 */

/** Everything inside the course, while it is published. */
export function fetchPublicOutline(signal?: AbortSignal): Promise<PublicOutline> {
  return apiRequest<PublicOutline>("/course", signal ? { signal } : {});
}

/**
 * What the course would cost with this code.
 *
 * It sends a code and nothing else — **never an amount**. The price that
 * comes back is the server's, worked out from the database, and it is the
 * only price this page is allowed to say out loud. A route that took a
 * figure from here would sell the course for a pound to anybody who opened
 * the network tab, however carefully the rest of the page was written.
 */
export function fetchQuote(code: string | null, signal?: AbortSignal): Promise<Quote> {
  return apiRequest<Quote>("/checkout/quote", {
    method: "POST",
    body: { code },
    ...(signal ? { signal } : {}),
  });
}

/* -- addresses the player hands to the browser ----------------------------- */

/**
 * These are URLs rather than fetches: a `<video>` element and hls.js fetch
 * them themselves, and the only thing this module can usefully decide is
 * where they live.
 *
 * They are the *free* routes, under `/api/course`, and deliberately not the
 * student's ones under `/api/learn`. The server proves the lesson is free on
 * every one of these requests — the playlist, each segment, the poster and
 * the key alike — so a lesson that stops being free stops playing mid-watch.
 */
export function freePlaylistUrl(lessonId: string): string {
  return `/api/course/lessons/${lessonId}/media/master.m3u8`;
}

export function freePosterUrl(lessonId: string): string {
  return `/api/course/lessons/${lessonId}/poster`;
}
