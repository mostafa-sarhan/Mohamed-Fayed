/**
 * The webhook handler: decide, answer, then send the email.
 *
 * The email goes out *after* the response, not before it. XPay allows thirty
 * seconds and treats a slower answer as a failed delivery, and an SMTP server
 * having a bad morning must not turn a settled payment into a retry storm.
 */

import type { RequestHandler } from "express";
import { afterResponse } from "../../lib/after-response.js";
import { sendPaymentMail } from "../../lib/payments/payment-mail.js";
import { handleXpayWebhook } from "../offer/services/webhook.service.js";

export const xpay: RequestHandler = async (req, res) => {
  // `express.raw` leaves a Buffer. An empty body still parses to a Buffer of
  // length zero, which the signature check refuses, so there is no case here.
  const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

  const result = await handleXpayWebhook({
    signature: req.get("xpay-signature"),
    body,
  });

  /*
   * One log line, and nothing in it that must not be logged.
   *
   * No body, no signature, no key, no card details — the event id and a
   * short note, which is what anybody debugging a delivery actually needs
   * and all XPay's dashboard needs to be cross-referenced against.
   */
  console.info(
    `[xpay webhook] ${String(result.status)} ${result.eventId ?? "-"} ${result.note}`,
  );

  res.status(result.status).json({ received: true });

  if (result.settled !== undefined) {
    const settled = result.settled;
    afterResponse("xpay settlement mail", async () => {
      await sendPaymentMail(settled);
    });
  }
};
