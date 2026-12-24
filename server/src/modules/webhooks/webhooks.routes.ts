/**
 * `POST /api/webhooks/xpay` — the one route XPay calls.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 *   MOUNTED IN app.ts BEFORE THE JSON PARSER, AND OUTSIDE THE ORIGIN CHECK.
 *
 *   Both are deliberate and both are load-bearing:
 *
 *   - **Before the JSON parser**, because the signature covers the raw bytes.
 *     Once `express.json()` has parsed the body, the bytes are gone, and
 *     re-serialising the object produces different bytes and a signature that
 *     never matches. There is no way to recover them afterwards.
 *   - **Outside the origin check**, because the caller is a server in another
 *     country with no browser, no Origin header and no cookie. The origin
 *     check exists to stop a cross-site write from somebody's browser; this
 *     request is neither cross-site nor from a browser, and the signature is
 *     a far stronger proof than an origin header ever was.
 *
 *   Also outside the student rate limiters, which are tuned for people:
 *   XPay's ordinary behaviour is thirteen retries per undelivered event, and
 *   throttling that is how an endpoint ends up disabled with real payments
 *   behind it. It has its own, far higher limit instead.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import express, { Router } from "express";
import { webhookLimiter } from "../../middlewares/rate-limit.js";
import * as controller from "./webhooks.controller.js";

export const webhookRoutes = Router();

webhookRoutes.post(
  "/xpay",
  webhookLimiter,
  // Raw bytes, and a small ceiling of its own: an event is a few kilobytes,
  // and this endpoint is unauthenticated until the signature is checked, so
  // it must not be a place to post a megabyte.
  express.raw({ type: "*/*", limit: "64kb" }),
  controller.xpay,
);
