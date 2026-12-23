import type { ReactNode } from "react";

/**
 * The quiet chip-coloured pill that sits in a row of two: "Copy all" and
 * "Download .txt", "Copy key" and "Show QR code".
 *
 * Shorter than `GhostButton` and meant to share a line with another of
 * itself, which is why it stretches rather than filling the column.
 */
export function PillButton({
  children,
  onClick,
  icon,
  disabled = false,
}: {
  children: ReactNode;
  onClick: () => void;
  /** Drawn before the label; give it `aria-hidden`. */
  icon?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full border-0 bg-chip px-3.5 text-[14px] font-semibold text-ink transition-colors duration-200 hover:bg-line disabled:cursor-not-allowed disabled:opacity-50"
    >
      {icon}
      {children}
    </button>
  );
}
