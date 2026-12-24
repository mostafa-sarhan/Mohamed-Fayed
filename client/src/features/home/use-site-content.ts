import { useEffect, useState } from "react";
import type { HomeContent } from "./content.types";
import { homeContent } from "./default-content";
import { mergeHomeContent } from "./merge-content";
import { getSite, type SavedHome } from "./site.api";
import type { Lang } from "../../i18n/lang";
import { fromOurEditor } from "./preview-frame";

/**
 * The message the editor sends its preview frame.
 *
 * A version number on the wire, because the editor and the page it previews
 * are the same build today and will not be forever: a frame left open across
 * a deploy would otherwise be handed a shape it does not understand and
 * render something wrong rather than nothing.
 */
export const PREVIEW_MESSAGE = "home-preview/1";

/**
 * What the framed page says when it is ready to be redrawn.
 *
 * The editor cannot know when this page's listener exists: the frame's `load`
 * event fires before React has mounted, so a draft posted on `load` arrives
 * at a window that is not listening yet and is lost without a trace — the
 * preview then sits there showing the saved page while the owner types, and
 * nothing about it looks broken.
 *
 * So the page asks, rather than the editor guessing. One message out, the
 * draft back, and the timing question disappears.
 */
export const PREVIEW_READY = "home-preview/ready/1";

export type PreviewMessage = { type: typeof PREVIEW_MESSAGE; home: SavedHome };

/**
 * What the home page says: built-in, then saved, then being edited.
 *
 * Three sources in order of authority, each one only overriding what it
 * actually has:
 *
 * 1. The built-in copy, which is complete and needs no network. It is what
 *    the first paint uses, so the page is readable before anything arrives.
 * 2. What the owner has saved, from `GET /api/site`.
 * 3. What the owner is typing right now, posted in by the editor around it.
 *
 * A failed fetch is not an error state. The built-in page is a real page,
 * and a marketing site that showed a banner because one request was slow
 * would be worse than one that simply says last week's headline.
 */
export function useSiteContent(lang: Lang): HomeContent {
  const built = homeContent(lang);
  const [saved, setSaved] = useState<SavedHome | null>(null);
  const [draft, setDraft] = useState<SavedHome | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        setSaved((await getSite(controller.signal)).home);
      } catch {
        // The built-in page stands. Nothing to say and nobody to say it to.
        if (!controller.signal.aborted) setFailed(true);
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  useEffect(() => {
    /*
     * Who is allowed to redraw this page.
     *
     * Three conditions, and all three matter:
     *
     * - **The same origin.** A page on another site can open this one in a
     *   frame and post to it; without this check it could rewrite the
     *   headline and screenshot the result as ours.
     * - **Our own parent.** Not just any same-origin window — the one that
     *   framed us. A second tab of our own dashboard has no business
     *   redrawing a frame it did not open.
     * - **The shape we know.** Anything else is ignored in silence, which is
     *   what a window that receives messages from extensions and dev tools
     *   has to do.
     */
    function listen(event: MessageEvent): void {
      if (!fromOurEditor(event)) return;

      const data: unknown = event.data;
      if (
        typeof data !== "object" ||
        data === null ||
        (data as { type?: unknown }).type !== PREVIEW_MESSAGE
      ) {
        return;
      }

      const home = (data as { home?: unknown }).home;
      if (typeof home === "object" && home !== null) setDraft(home as SavedHome);
    }

    window.addEventListener("message", listen);

    // Now say we are here. Only to our own parent, and only on our own
    // origin: a page that framed us from somewhere else learns nothing.
    if (window.parent !== window) {
      window.parent.postMessage({ type: PREVIEW_READY }, window.location.origin);
    }

    return () => {
      window.removeEventListener("message", listen);
    };
  }, []);

  const latest = draft ?? saved;
  if (latest !== null) return mergeHomeContent(built, latest, lang);

  /*
   * The words can be drawn before the answer; the picture at the top cannot.
   * A line that changes is a line that changes, but a face that is there for
   * half a second and then is somebody else's film looks like a mistake.
   */
  return failed ? built : { ...built, trailer: { ...built.trailer, poster: null } };
}
