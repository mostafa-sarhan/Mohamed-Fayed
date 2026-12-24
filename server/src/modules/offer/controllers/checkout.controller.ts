/**
 * Starting a payment, and the return page's question.
 *
 * The amount appears in none of these handlers' inputs. It is read from the
 * database or worked out by the service, every time.
 */

import type { RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import { getAuth } from "../../../types/request-auth.js";
import { AppError } from "../../../utils/app-error.js";
import {
  buyerById,
  startCardCheckout,
  startInstapayCheckout,
} from "../services/checkout.service.js";
import {
  paymentForStudent,
  waitingTransfer,
} from "../services/payment-status.service.js";

export const card: RequestHandler = async (req, res) => {
  const body = req.body as { code: string | null; lang: "ar" | "en" };
  const buyer = await buyerById(getAuth(req).userId);
  const started = await startCardCheckout(buyer, body.code, body.lang, requestOrigin(req));
  res.json(started);
};

export const instapay: RequestHandler = async (req, res) => {
  const body = req.body as { code: string | null; lang: "ar" | "en" };
  const buyer = await buyerById(getAuth(req).userId);
  const started = await startInstapayCheckout(buyer, body.code, body.lang, requestOrigin(req));
  res.json(started);
};

/**
 * What the return page asks: how is my payment going?
 *
 * A student sees only his own, which the service enforces by asking for the
 * payment *and* the owner in one query rather than fetching and then
 * comparing. The answer carries no provider reference and no session id —
 * the page has no use for either, and the order number is what a person
 * actually quotes.
 */
export const paymentStatus: RequestHandler = async (req, res) => {
  const { userId } = getAuth(req);

  const sessionId = req.params["sessionId"];
  if (typeof sessionId !== "string" || sessionId === "") {
    throw new AppError(404, "PAYMENT_NOT_FOUND", "There is no such payment.");
  }

  res.json(await paymentForStudent(userId, sessionId));
};

/** Has this student already told us they sent a transfer? */
export const waiting: RequestHandler = async (req, res) => {
  const transfer = await waitingTransfer(getAuth(req).userId);
  res.json({ transfer });
};
