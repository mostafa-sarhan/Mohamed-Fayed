import type { ReactNode } from "react";

/**
 * The quiet grey note under the device list.
 *
 * `flush` drops the top margin, for a caller that already spaces its children
 * — a dialog's gapped column, where the margin would be one gap too many.
 */
export function InfoNote({ children, flush = false }: { children: ReactNode; flush?: boolean }) {
  return (
    <div
      className={`flex items-start gap-2.5 rounded-[14px] bg-chip px-4 py-3.5 text-[13px] leading-[1.45] text-muted ${
        flush ? "" : "mt-5"
      }`}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" className="flex-none">
        <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10 9v4.8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="10" cy="6.4" r="1" fill="currentColor" />
      </svg>
      <span>{children}</span>
    </div>
  );
}
