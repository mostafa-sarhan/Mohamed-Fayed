import type { Role } from "@prisma/client";
import type { RequestHandler } from "express";
import { getAuth } from "../types/request-auth.js";
import { AppError } from "../utils/app-error.js";

/**
 * Gate a route on a role. Mount it after `requireAuth`, whose context carries
 * the role it read from the database — never one the client sent.
 *
 * 403 and not 404: the caller is authenticated, and hiding that the route
 * exists is not worth the confusing error.
 */
export function requireRole(role: Role): RequestHandler {
  return (req, _res, next) => {
    if (getAuth(req).role !== role) {
      return next(new AppError(403, "FORBIDDEN", "You do not have access to this."));
    }
    next();
  };
}
