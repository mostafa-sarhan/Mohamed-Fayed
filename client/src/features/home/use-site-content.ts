import { useCallback, useEffect, useState } from "react";
import type { HomeContent } from "./content.types";
import { drawHome } from "./draw-home";
import { pageWords } from "./page-words";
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

export type SiteContent = {
  /** Null until it is known: nothing is drawn that might not be his. */
  content: HomeContent | null;
  /** It could not be fetched, and nobody has asked again yet. */
  failed: boolean;
  retry: () => void;
};

/**
 * What the home page says: what the owner has saved, or, inside the editor's
 * frame, what he is typing right now.
 */
export function useSiteContent(lang: Lang): SiteContent {
  const [saved, setSaved] = useState<SavedHome | null>(null);
  const [draft, setDraft] = useState<SavedHome | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        setSaved((await getSite(controller.signal)).home);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    })();

    return () => {
      controller.abort();
    };
  }, [attempt]);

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

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((at) => at + 1);
  }, []);

  const home = draft ?? saved;
  return {
    content: home === null ? null : drawHome(pageWords(lang), home, lang),
    failed: failed && home === null,
    retry,
  };
}
