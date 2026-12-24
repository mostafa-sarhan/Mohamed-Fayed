import { useEffect } from "react";

/**
 * The home page while it stands inside the dashboard's editor.
 *
 * There it is something to look at and point at, not a site to use: pressing
 * a part of it opens that part's form instead of following a link or starting
 * a payment, and the editor can ask it to scroll to the part being edited.
 *
 * None of this exists on the public page. It begins only when our own editor,
 * the window that framed this one, asks for a part.
 */

/** The parts the editor has a form for, in the page's order. */
export const PREVIEW_PARTS = ["opening", "work", "audiences", "mentor", "marks", "questions"] as const;
export type PreviewPart = (typeof PREVIEW_PARTS)[number];

/** Editor to page: show this part. */
export const PREVIEW_SHOW = "home-preview/show/1";
/** Page to editor: this part was pressed. */
export const PREVIEW_PRESSED = "home-preview/pressed/1";

/** Where each part is on the page, and what counts as pressing it. */
const WHERE: Record<PreviewPart, { at: string; pressed: string }> = {
  opening: { at: ".hm-hero", pressed: ".hm-hero, .hm-trailer" },
  work: { at: ".hm-gallery", pressed: ".hm-scene, .hm-gallery" },
  audiences: { at: ".hm-audiences", pressed: ".hm-audiences" },
  mentor: { at: ".hm-mentor", pressed: ".hm-mentor" },
  marks: { at: ".hm-logos", pressed: ".hm-logos" },
  questions: { at: ".hm-faq", pressed: ".hm-faq" },
};

/** Room left above a part, for the site's own bar. */
const ABOVE = 24;

/** True only for a message from the same-origin window that framed this page. */
export function fromOurEditor(event: MessageEvent): boolean {
  return (
    event.origin === window.location.origin &&
    window.parent !== window &&
    event.source === window.parent
  );
}

export function isPreviewPart(value: unknown): value is PreviewPart {
  return PREVIEW_PARTS.some((part) => part === value);
}

function show(part: PreviewPart): void {
  const element = document.querySelector(WHERE[part].at);
  if (element === null) return;

  const box = element.getBoundingClientRect();
  const top = box.top + window.scrollY;
  let to = top - ABOVE;
  if (part === "opening") to = 0;
  // He is lit up as his section goes by, so stop where he has been.
  if (part === "mentor") to = top + Math.max(0, box.height - window.innerHeight) * 0.95;
  if (part === "marks") to = top - window.innerHeight * 0.7;

  window.scrollTo({ top: to, behavior: "smooth" });
}

export function usePreviewFrame(): void {
  useEffect(() => {
    if (window.parent === window) return;
    let edited = false;

    function press(event: Event): void {
      event.preventDefault();
      event.stopPropagation();
      const target = event.target;
      if (event.type !== "click" || !(target instanceof Element)) return;

      const part = PREVIEW_PARTS.find((one) => target.closest(WHERE[one].pressed) !== null);
      if (part !== undefined) {
        window.parent.postMessage({ type: PREVIEW_PRESSED, part }, window.location.origin);
      }
    }

    function listen(event: MessageEvent): void {
      if (!fromOurEditor(event)) return;
      const data = event.data as { type?: unknown; part?: unknown } | null;
      if (data?.type !== PREVIEW_SHOW || !isPreviewPart(data.part)) return;

      if (!edited) {
        edited = true;
        // Before anything on the page hears of it.
        document.addEventListener("click", press, true);
        document.addEventListener("submit", press, true);
      }
      show(data.part);
    }

    window.addEventListener("message", listen);
    return () => {
      window.removeEventListener("message", listen);
      document.removeEventListener("click", press, true);
      document.removeEventListener("submit", press, true);
    };
  }, []);
}
