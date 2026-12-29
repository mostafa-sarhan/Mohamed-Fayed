import { useEffect, useState, type ReactNode } from "react";
import { OfferContext } from "./offer-context";
import { getPublicOffer, type PublicOffer } from "./offer.api";

/**
 * The price, fetched once and shared by everything that says it out loud.
 *
 * Three places on the site name a figure — the navbar's buy bar, the green
 * launch strip, and the price section on the home page — and before this they
 * each read the same constant. Now they each read the same fetch: one
 * request, one answer, no chance of the strip and the section disagreeing
 * because one of them re-rendered and the other did not.
 *
 * `null` while it is on its way, and `null` for good if it fails. Every
 * reader has to cope with not knowing yet, and they do it the same way: keep
 * the space, say nothing. A price is the one number on this page that must
 * never be guessed at, so showing a stale or invented one while waiting would
 * be worse than showing none.
 */
export function OfferProvider({ children }: { children: ReactNode }) {
  const [offer, setOffer] = useState<PublicOffer | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void (async () => {
      try {
        setOffer(await getPublicOffer(controller.signal));
      } catch {
        // Nothing to say. The page is readable without a price, and the
        // alternative — an error banner across a marketing page because one
        // number is late — helps nobody.
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  return <OfferContext.Provider value={offer}>{children}</OfferContext.Provider>;
}
