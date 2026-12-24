/**
 * Overview and Payments, and the owner's two decisions about a transfer.
 *
 * All of it behind `requireAdmin`, which answers a signed-in student and a
 * signed-out visitor alike with 404 — the dashboard does not confirm its own
 * existence to anybody who has no business in it.
 */

import type { RequestHandler } from "express";
import { requestOrigin } from "../../../lib/audit.js";
import { getAdmin } from "../../../types/request-admin.js";
import { AppError } from "../../../utils/app-error.js";
import type { PaymentListQuery } from "../schemas/overview.schema.js";
import {
  approveTransfer,
  refuseTransfer,
} from "../services/overview/payment-review.js";
import { getOverview, listPayments } from "../services/overview/index.js";

export const overview: RequestHandler = async (_req, res) => {
  res.json(await getOverview());
};

export const payments: RequestHandler = async (req, res) => {
  res.json(await listPayments(req.query as unknown as PaymentListQuery));
};

/* -- the owner's two decisions about a waiting transfer -------------------- */

export const approvePayment: RequestHandler = async (req, res) => {
  const { reference } = req.body as { reference: string | null };
  const id = req.params["id"];
  if (typeof id !== "string" || id === "") {
    throw new AppError(404, "PAYMENT_NOT_FOUND", "There is no such payment.");
  }

  res.json(
    await approveTransfer(id, reference, {
      actorId: getAdmin(req).userId,
      origin: requestOrigin(req),
    }),
  );
};

export const refusePayment: RequestHandler = async (req, res) => {
  const { reason } = req.body as { reason: string };
  const id = req.params["id"];
  if (typeof id !== "string" || id === "") {
    throw new AppError(404, "PAYMENT_NOT_FOUND", "There is no such payment.");
  }

  res.json(
    await refuseTransfer(id, reason, {
      actorId: getAdmin(req).userId,
      origin: requestOrigin(req),
    }),
  );
};
