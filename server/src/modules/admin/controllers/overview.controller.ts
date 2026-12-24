/**
 * The two read-only pages: Overview and Payments.
 *
 * Both are behind `requireAdmin`, which answers a signed-in student and a
 * signed-out visitor alike with 404 — the dashboard does not confirm its own
 * existence to anybody who has no business in it.
 */

import type { RequestHandler } from "express";
import type { PaymentListQuery } from "../schemas/overview.schema.js";
import { getOverview, listPayments } from "../services/overview/index.js";

export const overview: RequestHandler = async (_req, res) => {
  res.json(await getOverview());
};

export const payments: RequestHandler = async (req, res) => {
  res.json(await listPayments(req.query as unknown as PaymentListQuery));
};
