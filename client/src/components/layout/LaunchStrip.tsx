import { useI18n } from "../../i18n/useI18n";
import { useOfferFigures } from "../../features/offer/useOffer";
import { formatNumber } from "../../lib/relative-time";

/**
 * The green strip above the bar: what the course costs during the launch.
 *
 * It states the offer and links nowhere — it is a notice, not a control, and
 * a whole strip of page that quietly navigates when pressed is a trap for
 * anyone who meant to tap the bar underneath it. The desktop bar carries it;
 * on a phone the offer is in the buy bar at the bottom instead, which is
 * where the design puts it and where a thumb already is.
 *
 * The numbers come from the server and are formatted by the language, so
 * both read 4,000 in Western digits with the currency on the side its
 * language puts it.
 *
 * Nothing at all until the answer arrives, and nothing if there is no offer
 * running. A strip that announced a launch price it did not yet know would be
 * worse than one that appears a moment late, and the strip sits above the
 * bar rather than inside it, so it can come and go without moving the page
 * under anybody's thumb.
 */
export function LaunchStrip() {
  const { t, locale } = useI18n();
  const figures = useOfferFigures();

  if (!figures.offerIsRunning || figures.price === null || figures.oldPrice === null) {
    return null;
  }

  const price = t.nav.money(formatNumber(figures.price, locale));
  const oldPrice = formatNumber(figures.oldPrice, locale);
  const seats = formatNumber(figures.seats ?? 0, locale);

  return (
    <div className="flex min-h-10 items-center justify-center gap-2.5 bg-accent px-3.5 py-1.5 text-center text-[13px] font-medium text-on-accent nav:gap-3.5 nav:px-5 nav:text-[14px]">
      <span>
        {t.nav.offer.lead(price)} <StruckPrice>{oldPrice}</StruckPrice> {t.nav.offer.tail(seats)}
      </span>
    </div>
  );
}

/**
 * The old price, crossed out.
 *
 * A drawn bar rather than `line-through`: the design's rule sits at a slight
 * angle and overhangs both ends, and the browser's own strike does neither.
 * `<del>` is still the element, so it is a deletion to a screen reader as
 * well as to the eye.
 */
function StruckPrice({ children }: { children: string }) {
  return (
    <del className="relative mx-[5px] inline-block no-underline opacity-75 after:absolute after:inset-x-[-5px] after:top-[calc(50%-1px)] after:h-[2.5px] after:-rotate-12 after:rounded-sm after:bg-current after:content-['']">
      {children}
    </del>
  );
}
