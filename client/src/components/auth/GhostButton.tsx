import type { ReactNode } from "react";

/**
 * The quiet full-width button: same size as the primary one, chip-coloured
 * instead of ink.
 *
 * For a second action on a page that already has a main one — "Resend link"
 * under "Check your email". Disabled rather than hidden while it is locked,
 * because a control that vanishes after being pressed leaves the page looking
 * as though nothing happened.
 */
export function GhostButton({
  children,
  disabled = false,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="h-[52px] w-full cursor-pointer rounded-full border-0 bg-chip text-[15px] font-semibold text-ink transition-colors duration-200 hover:bg-line disabled:cursor-not-allowed disabled:opacity-50"
    >
      {children}
    </button>
  );
}
