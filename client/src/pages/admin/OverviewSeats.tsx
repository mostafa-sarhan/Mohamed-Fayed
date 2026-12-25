import { formatEgp } from "../../features/admin/money";
import type { Overview } from "../../features/admin/overview.api";
import { useI18n } from "../../i18n/useAdminI18n";

/**
 * The launch offer, drawn as places.
 *
 * One square per place, ten to a row, filled from the start of the row —
 * which is the right in Arabic and the left in English, and is nothing more
 * than the writing direction doing its job.
 *
 * Over a hundred places the squares stop meaning anything: a hundred and
 * fifty of them is a texture, not a count, so past that it becomes a plain
 * bar with the same two lines under it.
 */

/** Squares to a row, and the most of them worth drawing at all. */
const PER_ROW = 10;
const MOST_SQUARES = 100;

export function SeatsCard({
  offer,
  currency,
}: {
  offer: Overview["offer"];
  currency: string;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.overview.seats;

  // Nothing to show when no offer is running: the price card says the price,
  // and an empty grid of places would be a question nobody asked.
  if (offer.seatsTotal === null || offer.seatsLeft === null) return null;

  const total = offer.seatsTotal;
  const left = offer.seatsLeft;
  const taken = Math.max(0, total - left);
  const numbers = new Intl.NumberFormat(locale);

  return (
    <section className="nav:w-[320px]">
      <h2 className="sr-only">{words.title}</h2>

      {total > MOST_SQUARES ? (
        <div
          role="img"
          aria-label={words.taken(numbers.format(taken), numbers.format(total))}
          className="h-3 w-full overflow-hidden rounded-full bg-chip"
        >
          <div
            className="h-full rounded-full bg-ink"
            style={{ width: `${String(Math.round((taken / total) * 100))}%` }}
          />
        </div>
      ) : (
        <div
          role="img"
          aria-label={words.taken(numbers.format(taken), numbers.format(total))}
          className="grid gap-1.5"
          style={{ gridTemplateColumns: `repeat(${String(Math.min(PER_ROW, total))}, 1fr)` }}
        >
          {Array.from({ length: total }, (_, at) => (
            <span
              key={at}
              aria-hidden="true"
              className={`aspect-square rounded-[5px] ${at < taken ? "bg-ink" : "bg-chip"}`}
            />
          ))}
        </div>
      )}

      {left === 0 ? (
        <p className="m-0 mt-3 text-[13px] font-semibold text-ink">
          {words.soldOut(formatEgp(offer.fullPriceCents, t.admin.common, currency))}
        </p>
      ) : (
        <>
          <p className="m-0 mt-3 text-[13px] font-semibold text-ink">
            {words.left(words.seats(left), formatEgp(offer.priceCents, t.admin.common, currency))}
          </p>
          <p className="m-0 mt-0.5 text-[13px] text-muted">
            {words.then(formatEgp(offer.fullPriceCents, t.admin.common, currency))}
          </p>
        </>
      )}
    </section>
  );
}
