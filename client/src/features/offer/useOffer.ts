import { useContext, useMemo } from "react";
import { OfferContext } from "./offer-context";
import type { PublicOffer } from "./offer.api";

/** The current offer, or null while it is on its way. */
export function useOffer(): PublicOffer | null {
  return useContext(OfferContext);
}

/**
 * The three numbers the chrome actually prints, in whole pounds.
 *
 * Pounds because that is what is said out loud and written on the page; the
 * piastres exist so no amount is ever a fraction, not so they can be shown.
 * `null` throughout while the answer is on its way, and for a price nobody has
 * set yet.
 */
export function useOfferFigures(): {
  price: number | null;
  oldPrice: number | null;
  seats: number | null;
  offerIsRunning: boolean;
  /** The server has answered. A null price after that is "none set". */
  known: boolean;
} {
  const offer = useOffer();

  return useMemo(() => {
    if (offer === null) {
      return { price: null, oldPrice: null, seats: null, offerIsRunning: false, known: false };
    }

    return {
      // No price set is no price, not a free course.
      price: offer.priceCents > 0 ? Math.round(offer.priceCents / 100) : null,
      oldPrice: offer.fullPriceCents > 0 ? Math.round(offer.fullPriceCents / 100) : null,
      seats: offer.seatsTotal,
      offerIsRunning: offer.offerIsRunning,
      known: true,
    };
  }, [offer]);
}
