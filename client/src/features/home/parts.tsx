import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowIcon } from "../../components/layout/nav-icons";
import { SOCIAL_ICONS } from "../../components/layout/social-icons";

/** The pieces more than one section of the home page uses. */

/** Lines of a heading, each rising from behind its own edge. */
export function RisingLines({ lines }: { lines: string[] }) {
  return (
    <>
      {lines.map((line, index) => (
        <span key={`${String(index)}-${line}`} className="hm-line">
          <span>{line} </span>
        </span>
      ))}
    </>
  );
}

/** The green button with the light tile that holds the arrow. */
export function JoinButton({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="hm-join">
      <span>{children}</span>
      <i aria-hidden="true">
        <ArrowIcon size={18} />
      </i>
    </Link>
  );
}

/**
 * Both ways in. The second is the join page with InstaPay already chosen: a
 * transfer needs an account and an order number behind it, or the owner has
 * money and nobody to open the course for.
 */
export function JoinButtons({
  joinHref,
  join,
  instapayHref,
  instapay,
}: {
  joinHref: string;
  join: string;
  instapayHref: string | null;
  instapay: string;
}) {
  return (
    <div className="hm-buttons">
      <JoinButton to={joinHref}>{join}</JoinButton>
      {instapayHref === null ? null : (
        <Link to={instapayHref} className="hm-outline">
          {SOCIAL_ICONS.whatsapp}
          <span>{instapay}</span>
        </Link>
      )}
    </div>
  );
}

/** One of the two arrows that turn over the films. */
export function Arrow({
  side,
  label,
  onClick,
}: {
  side: "previous" | "next";
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      // Its own press, not the start of a swipe.
      onPointerDown={(event) => event.stopPropagation()}
      aria-label={label}
      className={`hm-arrow is-${side}`}
    >
      <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
        <path
          d={side === "previous" ? "M12.5 4 6.5 10l6 6" : "M7.5 4l6 6-6 6"}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        />
      </svg>
    </button>
  );
}
