/**
 * The owner's price card and coupons.
 *
 * Every change here is audited. A price or a coupon is the difference between
 * a student paying 4,000 and 400, so "who set this, and when" has to survive
 * long after the dashboard has forgotten.
 */

import type { RequestHandler } from "express";
import { PIASTRES_PER_POUND } from "../../../lib/money/pricing.js";
import { requestOrigin, writeAuditLog } from "../../../lib/audit.js";
import { getAdmin } from "../../../types/request-admin.js";
import type {
  CouponStateInput,
  NewCouponInput,
  PriceInput,
} from "../../offer/schemas/offer.types.js";
import {
  changePrice,
  createCoupon,
  currentOffer,
  listCoupons,
  setCouponActive,
  type CouponWithUses,
} from "../../offer/services/offer.service.js";

/** Pounds in the dashboard, piastres in the database. Converted in one place. */
const toCents = (pounds: number | null): number | null =>
  pounds === null ? null : pounds * PIASTRES_PER_POUND;

/** What the dashboard shows a coupon as. */
function forDashboard(coupon: CouponWithUses) {
  return {
    id: coupon.id,
    code: coupon.code,
    percentOff: coupon.percentOff,
    amountCents: coupon.amountCents,
    maxUses: coupon.maxUses,
    endsAt: coupon.endsAt?.toISOString() ?? null,
    isActive: coupon.isActive,
    uses: coupon.uses,
    payCents: coupon.payCents,
    createdAt: coupon.createdAt.toISOString(),
  };
}

/** The price card: what is set, and what is being charged because of it. */
export const readPricing: RequestHandler = async (_req, res) => {
  const offer = await currentOffer();
  res.json(offer);
};

export const writePricing: RequestHandler = async (req, res) => {
  const body = req.body as PriceInput;
  const actor = getAdmin(req);

  const offer = await changePrice({
    priceCents: body.pricePounds * PIASTRES_PER_POUND,
    offerPriceCents: toCents(body.offerPricePounds),
    offerSeats: body.offerSeats,
    offerIsOn: body.offerIsOn,
  });

  await writeAuditLog({
    action: "pricing.changed",
    targetType: "course",
    actorId: actor.userId,
    origin: requestOrigin(req),
    meta: {
      priceCents: offer.priceCents,
      fullPriceCents: offer.fullPriceCents,
      offerIsRunning: offer.offerIsRunning,
      seatsTotal: offer.seatsTotal,
    },
  });

  res.json(offer);
};

export const readCoupons: RequestHandler = async (_req, res) => {
  const coupons = await listCoupons();
  const offer = await currentOffer();

  res.json({
    coupons: coupons.map(forDashboard),
    // The table's subtitle says what the discounts come off, so the page
    // never has to guess at the current price itself.
    currentPriceCents: offer.priceCents,
    currency: offer.currency,
  });
};

export const addCoupon: RequestHandler = async (req, res) => {
  const body = req.body as NewCouponInput;
  const actor = getAdmin(req);

  const coupon = await createCoupon(
    {
      code: body.code,
      percentOff: body.percentOff,
      amountCents: toCents(body.amountPounds),
      maxUses: body.maxUses,
      endsOn: body.endsOn,
    },
    actor.userId,
  );

  await writeAuditLog({
    action: "coupon.created",
    targetType: "coupon",
    actorId: actor.userId,
    targetId: coupon.id,
    origin: requestOrigin(req),
    meta: {
      code: coupon.code,
      percentOff: coupon.percentOff,
      amountCents: coupon.amountCents,
      maxUses: coupon.maxUses,
    },
  });

  res.status(201).json(forDashboard(coupon));
};

/**
 * Switch a coupon on or off.
 *
 * There is no delete, and there will not be one: a coupon explains a payment,
 * and a deleted one turns every amount behind it into a mystery.
 */
export const changeCoupon: RequestHandler = async (req, res) => {
  const { id } = req.params as { id: string };
  const { isActive } = req.body as CouponStateInput;
  const actor = getAdmin(req);

  const coupon = await setCouponActive(id, isActive);

  await writeAuditLog({
    action: isActive ? "coupon.enabled" : "coupon.disabled",
    targetType: "coupon",
    actorId: actor.userId,
    targetId: coupon.id,
    origin: requestOrigin(req),
    meta: { code: coupon.code },
  });

  res.json(forDashboard(coupon));
};
