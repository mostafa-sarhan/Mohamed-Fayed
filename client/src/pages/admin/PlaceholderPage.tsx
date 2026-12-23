import type { ReactNode } from "react";

/**
 * A section of the dashboard that has its frame but not yet its page.
 *
 * Every section is reachable from the first day the frame exists, so the
 * navigation is the real thing and not a promise: the owner can click any
 * entry, land somewhere, bookmark it and come back. What each page says is
 * what it will do, in one line, and nothing else. No sample students, no
 * invented numbers, no buttons that do nothing — a page that pretends to
 * work is worse than one that admits it does not, because the owner cannot
 * tell which of the two they are looking at.
 *
 * Each stage replaces one of these files and touches nothing else.
 */
export function PlaceholderPage({
  title,
  children,
}: {
  title: string;
  /** One short line about what this page will do, plus any link back. */
  children: ReactNode;
}) {
  return (
    <div className="pt-4 nav:pt-5">
      {/*
        `tabIndex={-1}` is what lets the frame move focus here after a move
        between sections. It is not in the tab order: -1 means reachable by
        script only, so nobody tabs into a heading.
      */}
      <h1
        tabIndex={-1}
        className="m-0 text-[30px] font-medium leading-none tracking-[-0.045em] text-ink focus:outline-none"
      >
        {title}
      </h1>

      <div className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-muted">{children}</div>
    </div>
  );
}
