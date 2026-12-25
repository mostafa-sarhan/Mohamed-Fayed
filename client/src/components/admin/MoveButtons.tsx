import type { ReactNode } from "react";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * Move up and Move down.
 *
 * The honest reordering control: it works with a mouse, a keyboard, a touch
 * screen and a screen reader, and it is the only one of those four that
 * dragging manages. Dragging is the quick way for whoever can use it; this is
 * the way that always works.
 *
 * Disabled at the ends rather than hidden, so the row does not change width
 * as things move — and so the owner can see that a thing at the top is at the
 * top.
 */
export function MoveButtons({
  label,
  canUp,
  canDown,
  busy,
  onUp,
  onDown,
  className = "",
}: {
  /** What is being moved, for the button's name: "Move Foundations up". */
  label: string;
  canUp: boolean;
  canDown: boolean;
  busy: boolean;
  onUp: () => void;
  onDown: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const words = t.admin.course.move;

  return (
    <span className={`flex flex-none items-center gap-0.5 ${className}`}>
      <MoveButton
        name={words.up(label)}
        direction="up"
        disabled={!canUp || busy}
        onClick={onUp}
      >
        <path d="M10 15.5v-11M5 9.5l5-5 5 5" />
      </MoveButton>
      <MoveButton
        name={words.down(label)}
        direction="down"
        disabled={!canDown || busy}
        onClick={onDown}
      >
        <path d="M10 4.5v11M5 10.5l5 5 5-5" />
      </MoveButton>
    </span>
  );
}

function MoveButton({
  name,
  direction,
  disabled,
  onClick,
  children,
}: {
  name: string;
  /**
   * Which way it moves, as an attribute.
   *
   * So the page can find this button again after the list has redrawn,
   * without matching on the words in its label: a nudge to the very top
   * disables Move up, and focus has to land on Move down instead.
   */
  direction: "up" | "down";
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      data-move={direction}
      title={name}
      disabled={disabled}
      onClick={onClick}
      className="grid h-9 w-9 cursor-pointer place-items-center rounded-[10px] border-0 bg-transparent text-muted transition-colors duration-200 hover:bg-chip hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-muted nav:h-8 nav:w-8"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 20 20"
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </button>
  );
}
