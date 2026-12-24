import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { useLinks } from "../../routes/use-links";
import type { PolicyDoc } from "./policy.types";

const TABS: PolicyDoc["page"][] = ["refund", "terms", "privacy"];

/**
 * The three policies, as tabs across the top of the green panel.
 *
 * On a phone the row scrolls sideways and the current tab is brought into
 * view, because the current one is the third of three in Arabic and would
 * otherwise start off screen — somebody arriving on the privacy policy would
 * see two tabs, neither of them the page they are on.
 *
 * `inline: "center"` rather than "start": a tab pulled flush to the edge
 * reads as the first of the list rather than as one in the middle of it.
 * Instant, never smooth — this runs on load, and a row that slides sideways
 * by itself as the page settles looks like something went wrong.
 */
export function PolicyTabs({ current }: { current: PolicyDoc["page"] }) {
  const { t } = useI18n();
  const { to } = useLinks();
  const here = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const tab = here.current;
    if (!tab) return;

    /*
     * Guarded because this is a nicety, not the feature: a component that
     * throws when an optional scrolling API is missing takes the whole
     * policy down with it, and the words are the part that matters.
     *
     * Asked for unconditionally, without first checking that the row
     * overflows. It was written that way and it was wrong: this runs on
     * mount, before the Arabic webfont has settled, and at that moment the
     * row has not yet grown past its box — so the check said "nothing to
     * scroll" and the privacy tab, which is the far one in Arabic, stayed
     * off screen on a phone. With no check there is nothing to get wrong:
     * `block: "nearest"` and `inline: "center"` do nothing at all when the
     * tab is already fully in view, which is the case on every computer.
     */
    if (typeof tab.scrollIntoView !== "function") return;
    tab.scrollIntoView({ inline: "center", block: "nearest" });
  }, [current]);

  return (
    <nav className="pl-tabs" aria-label={t.policies.tabsLabel}>
      {TABS.map((page) => {
        const isHere = page === current;
        return (
          <Link
            key={page}
            to={to(page)}
            ref={isHere ? here : null}
            aria-current={isHere ? "page" : undefined}
          >
            {t.policies.tabs[page]}
          </Link>
        );
      })}
    </nav>
  );
}
