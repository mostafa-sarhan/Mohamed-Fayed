/**
 * The price, for a test that renders the chrome.
 *
 * The navbar, the launch strip and the home page's price section all read
 * `GET /api/offer` now, through `OfferProvider`. A test that stubs `fetch`
 * for its own reasons has to answer that route as well, or the figures it
 * is checking never arrive — and the test would be reporting on a page that
 * is still waiting rather than on the page a visitor sees.
 */

/** EGP 4,000 for the first fifty, down from 6,000: the launch, in piastres. */
export const LAUNCH_OFFER = {
  priceCents: 400_000,
  fullPriceCents: 600_000,
  currency: "EGP",
  offerIsRunning: true,
  seatsLeft: 50,
  seatsTotal: 50,
  isEnrollmentOpen: true,
};

/** No launch: one price, nothing struck through. */
export const PLAIN_PRICE = {
  ...LAUNCH_OFFER,
  priceCents: 600_000,
  offerIsRunning: false,
  seatsLeft: null,
  seatsTotal: null,
};

export function isOfferRequest(input: RequestInfo | URL): boolean {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return url.includes("/api/offer");
}

export function offerResponse(offer: typeof LAUNCH_OFFER = LAUNCH_OFFER): Response {
  return new Response(JSON.stringify(offer), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}
