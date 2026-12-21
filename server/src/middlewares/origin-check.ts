import type { RequestHandler } from "express";
import { env } from "../config/env.js";
import { AppError } from "../utils/app-error.js";

/** The methods that can change something, and so the ones worth guarding. */
const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Refuses a state-changing request whose Origin is some other site.
 *
 * This is the second half of the CSRF defence. `SameSite=Lax` already stops a
 * cross-site form post from carrying the cookies; this catches the cases it
 * does not cover and fails closed if a browser ever disagrees about what
 * "same site" means.
 *
 * A missing Origin is allowed through: curl and server-to-server callers send
 * none, and a browser always does on a cross-origin write, so the header's
 * absence is not the attack.
 */
export const originCheck: RequestHandler = (req, _res, next) => {
  if (!UNSAFE_METHODS.has(req.method)) return next();

  const origin = req.get("origin");
  if (origin !== undefined && origin !== env.CLIENT_ORIGIN) {
    return next(
      new AppError(403, "ORIGIN_NOT_ALLOWED", "This request came from an unexpected origin."),
    );
  }

  next();
};
