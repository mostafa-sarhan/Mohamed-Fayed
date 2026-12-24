import { useEffect, useState } from "react";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { useOfferFigures } from "../offer/useOffer";

/**
 * The bar across the bottom: the course's name, the price, and a way in.
 *
 * It appears once the top of the page has gone by, and gets out of the way
 * over the payment section and the footer — where it would be offering to
 * take somebody to a form they are already looking at, on top of the form.
 *
 * **A phone bar.** The design's own page leaves it static at the foot of the
 * document above 900px, which is a slip in the mock-up rather than a bar
 * anybody is meant to see: every approved computer screenshot is without
 * one, and every phone screenshot has it. The CSS hides it from 900px up;
 * this component is what decides, below that, whether it is up or down.
 */

/** How far down the page it waits before appearing. */
const AFTER = 1.1;

/** How close to the bottom it gives up, so it never sits on the footer. */
const BEFORE_END = 260;

export function BuyBar({ joinHref }: { joinHref: string }) {
  const { t, locale } = useI18n();
  const { price, oldPrice, offerIsRunning } = useOfferFigures();
  const [on, setOn] = useState(false);

  useEffect(() => {
    const look = (): void => {
      const pay = document.getElementById("pay");
      const box = pay?.getBoundingClientRect();
      const height = window.innerHeight;

      const pastTheTop = window.scrollY > height * AFTER;
      // The payment section is on screen, or nearly: it has the same button,
      // bigger, and the bar would cover the bottom of it.
      const overThePay =
        box !== undefined && box.top < height * 0.75 && box.bottom > 0;
      const nearTheEnd =
        window.scrollY > document.documentElement.scrollHeight - height - BEFORE_END;

      setOn(pastTheTop && !overThePay && !nearTheEnd);
    };

    look();
    window.addEventListener("scroll", look, { passive: true });
    window.addEventListener("resize", look);
    return () => {
      window.removeEventListener("scroll", look);
      window.removeEventListener("resize", look);
    };
  }, []);

  return (
    <div className={`cp-bar ${on ? "is-on" : ""}`} aria-hidden={!on}>
      <span className="cp-bar-name">{t.course.bar.name}</span>

      {/* Nothing at all until the price is known. A bar that grew by a line
          would move the button out from under a thumb already on it. */}
      <div>
        <b>{price === null ? "\u00A0" : t.nav.money(formatNumber(price, locale))}</b>
        {offerIsRunning && oldPrice !== null ? (
          <s>{formatNumber(oldPrice, locale)}</s>
        ) : null}
      </div>

      <a className="cp-join" href={joinHref} tabIndex={on ? undefined : -1}>
        <span>{t.course.join}</span>
        <i aria-hidden="true">
          <ArrowGlyph />
        </i>
      </a>
    </div>
  );
}

function ArrowGlyph() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
    </svg>
  );
}
