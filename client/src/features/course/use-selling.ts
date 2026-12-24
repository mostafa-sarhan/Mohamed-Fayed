import { useOffer } from "../offer/useOffer";
import type { PayMethod } from "./checkout-memory";
import { usePaySettings, type PaySettings } from "./use-pay-settings";

/**
 * Whether somebody can buy the course right now, and if not, why.
 *
 * Asked by the join page, which sells it, and by the content page, which must
 * not offer a way in that ends in "not today". One answer for both.
 */
export type Selling = {
  /**
   * - **loading** — the server has not said yet.
   * - **unknown** — it was asked and did not answer.
   * - **noPrice**, **closed**, **settingUp** — three different "no"s. The
   *   last one is a yes with no till behind it: enrolment is open and there
   *   is no way to take the money yet.
   * - **open** — a price, an open door and a way to pay.
   */
  state: "loading" | "unknown" | "noPrice" | "closed" | "settingUp" | "open";
  /** The ways to pay that are on, in the order they are drawn. */
  ways: PayMethod[];
  settings: PaySettings;
};

export function useSelling(priceFailed = false): Selling {
  const offer = useOffer();
  const settings = usePaySettings();

  const ways: PayMethod[] = [
    ...(settings.card ? (["card"] as const) : []),
    ...(settings.instapay ? (["instapay"] as const) : []),
  ];

  return { state: stateOf(), ways, settings };

  function stateOf(): Selling["state"] {
    if (offer === null) return priceFailed ? "unknown" : "loading";
    if (!settings.known) return "loading";
    if (offer.priceCents <= 0 || offer.fullPriceCents <= 0) return "noPrice";
    if (!offer.isEnrollmentOpen) return "closed";
    return ways.length === 0 ? "settingUp" : "open";
  }
}
