import { adminRequest } from "./admin.api";

/**
 * The price, the launch offer and the coupons, as the dashboard sees them.
 *
 * Amounts arrive and leave in piastres, except where the owner types them:
 * the two price fields and a coupon's flat amount are whole pounds, because
 * that is what is on the screen and what they would say out loud. The
 * conversion happens here and in the server's controller, nowhere in between.
 */

export type Offer = {
  /** What a student pays today. */
  priceCents: number;
  /** The full price, struck through on the site while an offer runs. */
  fullPriceCents: number;
  currency: string;
  offerIsRunning: boolean;
  seatsLeft: number | null;
  seatsTotal: number | null;
  isEnrollmentOpen: boolean;
};

export function getPricing(): Promise<Offer> {
  return adminRequest<Offer>("/pricing");
}

export type PriceChange = {
  pricePounds: number;
  offerPricePounds: number | null;
  offerSeats: number | null;
  offerIsOn: boolean;
};

export function putPricing(change: PriceChange): Promise<Offer> {
  return adminRequest<Offer>("/pricing", { method: "PUT", body: change });
}

export type Coupon = {
  id: string;
  code: string;
  percentOff: number | null;
  amountCents: number | null;
  maxUses: number | null;
  /** The instant the last day ends in Cairo, or null for no end date. */
  endsAt: string | null;
  isActive: boolean;
  /** Counted from paid payments, so it cannot drift from what was charged. */
  uses: number;
  /** What a student would pay with it today. */
  payCents: number;
  createdAt: string;
};

export type CouponList = {
  coupons: Coupon[];
  currentPriceCents: number;
  currency: string;
};

export function getCoupons(): Promise<CouponList> {
  return adminRequest<CouponList>("/coupons");
}

export type NewCoupon = {
  code: string;
  percentOff: number | null;
  amountPounds: number | null;
  maxUses: number | null;
  /** A plain day, "2027-01-31". The server turns it into the end of that day. */
  endsOn: string | null;
};

export function postCoupon(coupon: NewCoupon): Promise<Coupon> {
  return adminRequest<Coupon>("/coupons", { method: "POST", body: coupon });
}

/**
 * Switch a coupon on or off.
 *
 * There is no delete, by design: a coupon explains a payment, and removing
 * one would turn every amount behind it into an unexplained number.
 */
export function patchCoupon(id: string, isActive: boolean): Promise<Coupon> {
  return adminRequest<Coupon>(`/coupons/${id}`, { method: "PATCH", body: { isActive } });
}

/** What the table calls a coupon's state, in the design's own words. */
export type CouponState = "active" | "paused" | "used-up" | "ended";

export function couponState(coupon: Coupon, now = new Date()): CouponState {
  if (!coupon.isActive) return "paused";
  if (coupon.endsAt !== null && new Date(coupon.endsAt).getTime() < now.getTime()) return "ended";
  if (coupon.maxUses !== null && coupon.uses >= coupon.maxUses) return "used-up";
  return "active";
}
