import { useEffect, useRef, type RefObject } from "react";

/**
 * Keeps the keyboard inside one element while it is open.
 *
 * Shared by the dialog and the navigation drawer, which need exactly the same
 * four things and had no business each growing their own version: focus goes
 * in when it opens, Tab wraps at both ends instead of walking out into the
 * page underneath, Escape closes it, and focus returns to whatever opened it.
 *
 * The page behind stays in the document — it is not hidden or unmounted — so
 * without the wrap, Tab leaves a modal that is still covering the screen and
 * the next press lands on something nobody can see.
 */

const FOCUSABLE = [
  "a[href]",
  "button",
  "input",
  "select",
  "textarea",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

export type FocusTrapOptions = {
  /** Called on Escape. Leave it out where closing has to be refused. */
  onEscape?: (() => void) | undefined;
  /**
   * Focused on open, instead of the first thing inside.
   *
   * For a dialog that opens on a field: landing on the close button means the
   * first thing a screen reader says after the title is "close", and the
   * first thing a sighted person has to do is press Tab.
   */
  initial?: RefObject<HTMLElement> | undefined;
};

export function useFocusTrap(
  container: RefObject<HTMLElement>,
  { onEscape, initial }: FocusTrapOptions = {},
): void {
  /*
   * Held in a ref so that the effect below does not depend on its identity.
   *
   * Nearly every dialog in the dashboard is written
   * `onClose={() => setDialog(null)}`, which is a new function on every
   * render of the page behind it. With that function in the effect's
   * dependencies the whole trap tore down and set up again each time
   * anything above re-rendered — a refetch settling, a timer — and setting
   * up means focusing the first field. Focus jumped out from under whoever
   * was typing in the second one, and the characters they were in the middle
   * of went into the first.
   *
   * A ref also keeps Escape honest while `dismissable` changes: the handler
   * reads the current value rather than the one captured when it was bound.
   */
  const escape = useRef(onEscape);
  escape.current = onEscape;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const panel = container.current;

    function focusable(): HTMLElement[] {
      if (!panel) return [];
      return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
        (element) => !element.hasAttribute("disabled") && element.offsetParent !== null,
      );
    }

    (initial?.current ?? focusable()[0])?.focus();

    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === "Escape") {
        const close = escape.current;
        if (!close) return;
        event.preventDefault();
        close();
        return;
      }

      if (event.key !== "Tab") return;

      const items = focusable();
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      // Back where it came from. Without this, closing a dialog drops focus
      // onto <body> and the next Tab starts again from the top of the page.
      opener?.focus();
    };
  }, [container, initial]);
}

/**
 * Stops the page behind scrolling while something is over it.
 *
 * On a phone especially: without it, scrolling inside an open sheet carries
 * on into the page underneath once the sheet reaches its end, and the page
 * is left somewhere else when the sheet closes.
 */
export function useScrollLock(): void {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
}
