import { useOfferFigures } from "../offer/useOffer";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import type { HomeContent } from "./content.types";
import { JoinButtons, RisingLines } from "./parts";
import { useSeen } from "./use-scroll";

/**
 * The price, as wide as the page, rolling down from the full one.
 *
 * Every figure comes from the server. Without one the page says nothing
 * about money rather than a sentence with holes in it.
 */
export function Price({
  content,
  joinHref,
  instapayHref,
}: {
  content: HomeContent;
  joinHref: string;
  instapayHref: string | null;
}) {
  const { t, locale } = useI18n();
  const { price } = content;
  const { ref: heading, seen } = useSeen<HTMLHeadingElement>();
  const { ref: list, seen: ticked } = useSeen<HTMLUListElement>();
  const { offerIsRunning, oldPrice, price: now, seats } = useOfferFigures();

  return (
    <section id="price" className="hm-price hm-wide">
      <h2 ref={heading} className={`hm-rise ${seen ? "is-in" : ""}`}>
        <RisingLines lines={[price.heading]} />
      </h2>

      {/* No price set: no figure, and no gap where one would be. */}
      {now === null || oldPrice === null ? null : <BigPrice now={now} before={oldPrice} />}

      <div className="hm-split">
        <div className="hm-terms">
          {offerIsRunning && oldPrice !== null && seats !== null ? (
            <p>
              {price.lead(formatNumber(seats, locale))}{" "}
              <span>{price.instead(t.nav.money(formatNumber(oldPrice, locale)))}</span>
            </p>
          ) : null}
          <p>{price.how}</p>
          <JoinButtons
            joinHref={joinHref}
            join={price.join}
            instapayHref={instapayHref}
            instapay={price.instapay}
          />
        </div>

        <ul ref={list} className={`hm-includes ${ticked ? "is-in" : ""}`}>
          {price.includes.map((line) => (
            <li key={line}>
              <svg
                width="22"
                height="22"
                viewBox="0 0 20 20"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="m4 10.5 4 4L16 6" />
              </svg>
              <span>{line}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function BigPrice({ now, before }: { now: number; before: number }) {
  const { t, locale } = useI18n();
  const { ref, seen } = useSeen<HTMLDivElement>();
  const figure = formatNumber(now, locale);
  const full = formatNumber(before, locale);

  /*
   * The digits the first column rolls through. Only when that one column is
   * the whole difference: 6,000 to 4,000 rolls, 6,000 to 4,500 is just shown.
   */
  const from = Number(full[0]);
  const to = Number(figure[0]);
  const rolls = from > to && full.slice(1) === figure.slice(1);
  const column = rolls ? Array.from({ length: from - to + 1 }, (_, i) => from - i) : [to];

  return (
    <div
      ref={ref}
      role="img"
      aria-label={t.nav.money(figure)}
      dir="ltr"
      // Longer figures are set smaller, so the line always fits the page.
      style={
        {
          "--characters": figure.length,
          "--roll": seen ? `${String(-(column.length - 1) * 100)}%` : "0%",
        } as React.CSSProperties
      }
      className="hm-figure"
    >
      <span aria-hidden="true">
        <span className="hm-digit">
          {column.map((digit) => (
            <span key={digit}>{digit}</span>
          ))}
        </span>
        {figure.slice(1)}
      </span>
      <small aria-hidden="true">{t.nav.money("").trim()}</small>
    </div>
  );
}
