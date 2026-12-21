import type { Role } from "@prisma/client";
import type { Request } from "express";
import { AppError } from "../utils/app-error.js";

/**
 * What `requireAuth` attaches to a request.
 *
 * Every field here was read from the database during this request. Nothing in
 * it comes from the token beyond the two ids used to look it up, which is what
 * lets a suspension or a role change take effect immediately.
 */
export type AuthContext = {
  userId: string;
  sessionId: string;
  role: Role;
};

declare module "express-serve-static-core" {
  interface Request {
    auth?: AuthContext;
  }
}

/**
 * Reads the context a guard put on the request.
 *
 * Throws rather than returning undefined: reaching a handler without it means
 * the route was mounted without `requireAuth`, which is a wiring mistake, not
 * a request the client can cause. Answering 500 is right, and better than
 * every handler doing its own non-null assertion.
 */
export function getAuth(req: Request): AuthContext {
  if (!req.auth) {
    throw new AppError(500, "INTERNAL_ERROR", "Route is missing its authentication guard.");
  }
  return req.auth;
}
