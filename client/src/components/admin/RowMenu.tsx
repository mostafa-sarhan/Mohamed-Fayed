import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/**
 * A small menu behind a "…" button.
 *
 * Written rather than borrowed because the requirements are modest and the
 * failure modes are not: it closes on Escape and on a click elsewhere, it
 * returns focus to the button it came from, and the items are real buttons so
 * the arrow keys and Tab both behave the way the rest of the page does.
 *
 * Not a `role="menu"`: that contract promises arrow-key navigation and
 * typeahead, and a listbox of two buttons that claims to be a menu and then
 * does not move with the arrow keys is worse for a screen reader than a
 * plainly-described group of buttons. `aria-expanded` says it opens; what is
 * inside says what it is.
 */
export function RowMenu({
  label,
  children,
  align = "right",
}: {
  /** The button's accessible name: "More for Foundations". */
  label: string;
  /** Buttons. Each is given `onClick` that also closes the menu. */
  children: (close: () => void) => ReactNode;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };

    // `pointerdown`, not `click`: a click on another row's menu button would
    // otherwise open that one and close this one in an order that depends on
    // the browser.
    const onOutside = (event: PointerEvent): void => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };

    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onOutside);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onOutside);
    };
  }, [open]);

  const close = (): void => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div ref={wrapper} className="relative flex-none">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((shown) => !shown)}
        className="grid h-9 w-9 cursor-pointer place-items-center rounded-[10px] border-0 bg-transparent text-muted transition-colors duration-200 hover:bg-chip hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink nav:h-8 nav:w-8"
      >
        <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
          <circle cx="4" cy="10" r="1.6" />
          <circle cx="10" cy="10" r="1.6" />
          <circle cx="16" cy="10" r="1.6" />
        </svg>
      </button>

      {open ? (
        <div
          id={panelId}
          className={`absolute top-[calc(100%+4px)] z-20 flex min-w-[190px] flex-col rounded-[14px] border border-line bg-surface p-1.5 shadow-[0_16px_40px_-16px_var(--shadow)] ${
            // Pinned to the row's trailing edge, which follows the writing
            // direction rather than always being the right.
            align === "right" ? "end-0" : "start-0"
          }`}
        >
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

/** One line in a RowMenu. */
export function RowMenuItem({
  onClick,
  danger = false,
  children,
}: {
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-10 cursor-pointer items-center rounded-[10px] border-0 bg-transparent px-3 text-start text-[14px] font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink ${
        danger ? "text-danger hover:bg-danger-bg" : "text-ink hover:bg-chip"
      }`}
    >
      {children}
    </button>
  );
}
