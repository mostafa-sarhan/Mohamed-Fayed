import { useEffect, type RefObject } from "react";

/**
 * Escape and a click outside close a menu, and focus goes back where it came
 * from.
 *
 * Returning focus is the part that is easy to leave out and the part that
 * matters most: a menu that closes while focus is still inside it drops that
 * focus on the body, and the next Tab starts again from the top of the
 * document. Someone navigating by keyboard is then somewhere they did not
 * ask to be, with no way to tell where.
 */
export function useDismissable({
  open,
  close,
  container,
  trigger,
}: {
  open: boolean;
  close: () => void;
  /** The menu itself: a click inside it is not a click outside. */
  container: RefObject<HTMLElement | null>;
  /** What opened it, and where focus goes when it closes by Escape. */
  trigger: RefObject<HTMLElement | null>;
}): void {
  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      close();
      trigger.current?.focus();
    };

    /*
     * `pointerdown`, not `click`: a click fires after the press has already
     * moved focus, so by then the menu may have closed under the thing being
     * pressed. The trigger is excluded because its own handler toggles —
     * without that, pressing it while open would close it here and reopen it
     * there, and the menu would never shut.
     */
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (container.current?.contains(target)) return;
      if (trigger.current?.contains(target)) return;
      close();
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, close, container, trigger]);
}
