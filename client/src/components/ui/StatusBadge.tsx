import type { ReactNode } from "react";

export type StatusTone = "positive" | "pending" | "danger" | "neutral";

type Props = {
  tone: StatusTone;
  children: ReactNode;
  className?: string;
};

/** Always a word with the mark — colour never carries the meaning on its own. */
export function StatusBadge({ tone, children, className }: Props) {
  return (
    <span className={["fy-status", `fy-status--${tone}`, className].filter(Boolean).join(" ")}>
      {children}
    </span>
  );
}
