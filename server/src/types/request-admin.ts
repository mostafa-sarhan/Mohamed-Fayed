import type { Request } from "express";
import { AppError } from "../utils/app-error.js";

/**
 * What `requireAdmin` attaches to a request.
 *
 * Like `AuthContext`, every field was read from the database during this
 * request. There is no role here because there is nothing to branch on: the
 * guard has already established that this is the owner, and anything that
 * reached a handler is something the owner may do.
 */
export type AdminContext = {
  userId: string;
  sessionId: string;
};

declare module "express-serve-static-core" {
  interface Request {
    admin?: AdminContext;
  }
}

/** Reads the context the guard put on the request. See `getAuth`. */
export function getAdmin(req: Request): AdminContext {
  if (!req.admin) {
    throw new AppError(500, "INTERNAL_ERROR", "Route is missing its admin guard.");
  }
  return req.admin;
}
