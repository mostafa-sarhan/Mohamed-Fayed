import { SessionKind } from "@prisma/client";
import type { Request, RequestHandler } from "express";
import { prisma } from "../config/prisma.js";
import { isOwnerUsable } from "../modules/admin/services/admin.service.js";
import { ACCESS_COOKIE, ADMIN_ACCESS_COOKIE, readCookie } from "../lib/auth/cookies.js";
import { verifyAccessToken, verifyAdminAccessToken } from "../lib/auth/tokens.js";
import { AppError } from "../utils/app-error.js";

/**
 * The guard on everything under /api/admin except setup and sign-in.
 *
 * Four things have to hold, and all four are read from the database on every
 * request rather than taken from the token: the session exists, it is an
 * admin session, it is still live, and the account behind it is the owner —
 * active, with the role, at the address `OWNER_EMAIL` names. Demoting the
 * owner, revoking the session or pointing `OWNER_EMAIL` elsewhere therefore
 * takes effect on the next request, not whenever a fifteen-minute token runs
 * out.
 */

/** Nobody is signed in to the dashboard. */
function unauthenticated(): AppError {
  return new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
}

/**
 * What a signed-in student gets: the route does not exist.
 *
 * A student holds a valid session, so "401 sign in" would be nonsense — they
 * *are* signed in — and "403 not allowed" would confirm that /api/admin is a
 * real place with something behind it. 404 is the honest answer to the only
 * question they are entitled to ask: whether this URL is part of the site
 * they have access to. It is not.
 *
 * Built exactly as the app's own not-found handler builds it, down to the
 * message, so a student cannot tell a guarded route from a URL that was never
 * there. A test holds the two side by side.
 */
function notFound(req: Request): AppError {
  return new AppError(404, "NOT_FOUND", `No route for ${req.method} ${req.originalUrl}`);
}

/**
 * Is this request carrying a working student session?
 *
 * The student access cookie is scoped to `/`, so the browser sends it here
 * too. That is the whole reason this check is possible — and the reason it is
 * needed.
 */
async function hasStudentSession(req: Request): Promise<boolean> {
  const token = readCookie(req.cookies, ACCESS_COOKIE);
  if (!token) return false;

  const claims = await verifyAccessToken(token);
  if (!claims) return false;

  const session = await prisma.session.findUnique({ where: { id: claims.sid } });
  return (
    session !== null &&
    session.userId === claims.sub &&
    session.kind === SessionKind.STUDENT &&
    session.revokedAt === null &&
    session.expiresAt.getTime() > Date.now()
  );
}

/** How stale `lastSeenAt` may get before a request writes it. */
const LAST_SEEN_INTERVAL_MS = 60 * 1000;

export const requireAdmin: RequestHandler = async (req, _res, next) => {
  const token = readCookie(req.cookies, ADMIN_ACCESS_COOKIE);
  const claims = token ? await verifyAdminAccessToken(token) : null;

  if (!claims) {
    return next((await hasStudentSession(req)) ? notFound(req) : unauthenticated());
  }

  const session = await prisma.session.findUnique({ where: { id: claims.sid } });
  if (
    !session ||
    session.userId !== claims.sub ||
    session.kind !== SessionKind.ADMIN ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= Date.now()
  ) {
    return next((await hasStudentSession(req)) ? notFound(req) : unauthenticated());
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId } });

  // Role and address from the row, not from the token. A session minted while
  // the account was the owner stops working the moment it is not — whether it
  // was demoted, suspended, or left behind by OWNER_EMAIL moving to another
  // address.
  if (!user || !isOwnerUsable(user)) {
    return next(unauthenticated());
  }

  if (Date.now() - session.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date() },
    });
  }

  req.admin = { userId: user.id, sessionId: session.id };
  next();
};
