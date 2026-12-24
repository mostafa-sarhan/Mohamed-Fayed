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

/** Both ways in. The second needs a number to write to, so it waits for one. */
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
        <a href={instapayHref} target="_blank" rel="noopener noreferrer" className="hm-outline">
          {SOCIAL_ICONS.whatsapp}
          <span>{instapay}</span>
        </a>
      )}
    </div>
  );
}
