import type { RequestHandler } from "express";
import { prisma } from "../config/prisma.js";
import { AppError } from "../utils/app-error.js";
import { getAuth } from "../types/request-auth.js";

/**
 * The student's right to be here, proved on **every** request.
 *
 * Not once at sign-in, not once when the course page loads: every request,
 * including every segment of every film. That is the expensive-sounding
 * choice and it is the only correct one. Access can be taken away — a refund,
 * a chargeback, a shared account — and the moment it is, the next thing the
 * player asks for has to be refused. A check done once at the start of a
 * lesson is a check that lets somebody watch to the end of a course they were
 * removed from an hour ago.
 *
 * It is one indexed count against a table of enrolments. That is the price,
 * and it is worth paying.
 *
 * **One code for every way it can fail**, so the answer says "you cannot have
 * this" and never why. "Not enrolled", "enrolment revoked" and "course
 * exists but not yours" are the same refusal from outside, and keeping them
 * the same means nobody can learn the shape of somebody else's account by
 * reading our error codes.
 */
export const NOT_ENROLLED = "NOT_ENROLLED";

function notEnrolled(): AppError {
  return new AppError(403, NOT_ENROLLED, "You do not have access to this course.");
}

/**
 * Must be mounted after `requireAuth`, which is what proves who is calling
 * and refuses a suspended account.
 */
export const requireEnrolled: RequestHandler = async (req, _res, next) => {
  const { userId } = getAuth(req);

  const live = await prisma.enrollment.count({ where: { userId, revokedAt: null } });
  if (live === 0) return next(notEnrolled());

  next();
};
