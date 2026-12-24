/**
 * What the course costs, read from the server.
 *
 * It used to be three numbers in `config/site.ts`. It is now one public
 * route, because the owner changes the price from the dashboard and a
 * constant compiled into the page would go on advertising last month's
 * launch until somebody rebuilt the site.
 */
import { apiRequest } from "../../lib/api";

export type PublicOffer = {
  /** What a student pays today, in piastres. */
  priceCents: number;
  /** The full price, struck through beside it while an offer runs. */
  fullPriceCents: number;
  currency: string;
  offerIsRunning: boolean;
  seatsLeft: number | null;
  seatsTotal: number | null;
  isEnrollmentOpen: boolean;
};

export function getPublicOffer(signal?: AbortSignal): Promise<PublicOffer> {
  return apiRequest<PublicOffer>("/offer", signal ? { signal } : {});
}
