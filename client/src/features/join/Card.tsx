import { useState } from "react";
import { Link } from "react-router-dom";
import { useI18n } from "../../i18n/useI18n";
import { formatNumber } from "../../lib/relative-time";
import { useLinks } from "../../routes/use-links";
import { TickGlyph } from "../course/glyphs";
import type { Coupon } from "../course/use-coupon";
import { homeContent } from "../home/default-content";
import { useOffer } from "../offer/useOffer";
import { REFUND_DAYS, REFUND_WATCHED_PERCENT } from "../policies/refund-rule";

/** Pounds are what is said out loud; the server counts in piastres. */
const POUNDS = 100;

/**
 * The green card: what it costs, what is in it, and the way out of it.
 *
 * **Every figure came from the server.** The big one is the quote's, the
 * struck one is the offer's, and nothing is multiplied or subtracted here
 * except to say how much a launch took off — which is why the number on the
 * page cannot disagree with the number at the till.
 */
export function Card({ coupon, selling }: { coupon: Coupon; selling: boolean }) {
  const { t, lang, locale } = useI18n();
  const { to } = useLinks();
  const offer = useOffer();
  const words = t.join.card;

  const pounds = (cents: number): string => formatNumber(Math.round(cents / POUNDS), locale);
  const payCents = coupon.quote?.payCents ?? offer?.priceCents ?? 0;
  const fullCents = offer?.fullPriceCents ?? 0;
  const amount = t.nav.money(pounds(payCents));
  const applied = coupon.state === "applied" && coupon.quote !== null && coupon.appliedCode !== null;

  return (
    <aside className="jn-card" aria-label={words.title}>
      <p>{words.title}</p>

      {payCents > 0 ? (
        <>
          <p className="jn-price" role="img" aria-label={words.totalLabel(amount)}>
            <b aria-hidden="true">{pounds(payCents)}</b>
            <small aria-hidden="true">{t.nav.money("").trim()}</small>
          </p>
          {offer?.offerIsRunning === true && fullCents > payCents ? (
            <p>
              {offer.seatsTotal === null
                ? words.instead
                : words.launch(formatNumber(offer.seatsTotal, locale))}{" "}
              <s>{pounds(fullCents)}</s>
            </p>
          ) : null}
        </>
      ) : null}

      <ul>
        {homeContent(lang).price.includes.map((line) => (
          <li key={line}>
            <TickGlyph />
            <span>{line}</span>
          </li>
        ))}
      </ul>

      {selling && payCents > 0 ? (
        <CodeBox
          coupon={coupon}
          applied={
            applied
              ? words.coupon(
                  coupon.appliedCode ?? "",
                  t.nav.money(pounds(coupon.quote?.discountCents ?? 0)),
                )
              : null
          }
        />
      ) : null}

      <p className="jn-refund">
        <Link to={to("refund")}>
          {words.refund(
            formatNumber(REFUND_DAYS, locale),
            formatNumber(REFUND_WATCHED_PERCENT, locale),
          )}
        </Link>
      </p>
    </aside>
  );
}

function CodeBox({ coupon, applied }: { coupon: Coupon; applied: string | null }) {
  const { t } = useI18n();
  const words = t.join.card;
  // Open from the start for somebody who comes back with a code in the box.
  const [open, setOpen] = useState(coupon.typed !== "");

  const message =
    applied ??
    (coupon.state === "rejected"
      ? words.rejected
      : coupon.state === "stopped"
        ? words.stopped
        : coupon.state === "trouble"
          ? words.trouble
          : null);

  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{words.codeQuestion}</summary>
      <form
        className="jn-code"
        onSubmit={(event) => {
          event.preventDefault();
          coupon.apply();
        }}
      >
        <input
          dir="auto"
          autoComplete="off"
          maxLength={20}
          aria-label={words.codeLabel}
          placeholder={words.codeLabel}
          value={coupon.typed}
          onChange={(event) => coupon.setTyped(event.target.value)}
        />
        <button type="submit" disabled={coupon.busy || coupon.typed.trim() === ""}>
          {coupon.busy ? words.applying : words.apply}
        </button>
        {/* Announced without taking the focus from the box. */}
        <p role="status">
          {message}
          {applied === null ? null : (
            <>
              {" "}
              <button type="button" onClick={coupon.remove}>
                {words.remove}
              </button>
            </>
          )}
        </p>
      </form>
    </details>
  );
}
