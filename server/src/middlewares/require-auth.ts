import { SessionKind, UserStatus } from "@prisma/client";
import type { RequestHandler } from "express";
import { prisma } from "../config/prisma.js";
import { ACCESS_COOKIE, readCookie } from "../lib/auth/cookies.js";
import { verifyAccessToken } from "../lib/auth/tokens.js";
import { AppError } from "../utils/app-error.js";

/** One message for every way this can fail, so none of them is a probe. */
function unauthenticated(): AppError {
  return new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
}

/**
 * How stale `lastSeenAt` is allowed to get. Without a floor, every request
 * from a signed-in user would be a write.
 */
const LAST_SEEN_INTERVAL_MS = 60 * 1000;

/**
 * Proves who is calling, from the database rather than from the token.
 *
 * The token is only a claim of two ids. This loads the session and the user
 * behind them and checks both are still good, so a revoked session or a
 * suspended account stops working on the next request instead of whenever the
 * 15-minute token happens to run out.
 */
export const requireAuth: RequestHandler = async (req, _res, next) => {
  const token = readCookie(req.cookies, ACCESS_COOKIE);
  if (!token) return next(unauthenticated());

  const claims = await verifyAccessToken(token);
  if (!claims) return next(unauthenticated());

  const session = await prisma.session.findUnique({ where: { id: claims.sid } });

  // The session must be the one this token was minted for. Without the userId
  // check, a token naming someone else's session id would pass.
  //
  // And it must be a student session: the two kinds are different doors with
  // different cookies and different rules, and an admin session must not be
  // able to act as a signed-in site visitor on the strength of its session id.
  if (
    !session ||
    session.userId !== claims.sub ||
    session.kind !== SessionKind.STUDENT ||
    session.revokedAt !== null ||
    session.expiresAt.getTime() <= Date.now()
  ) {
    return next(unauthenticated());
  }

  const user = await prisma.user.findUnique({ where: { id: session.userId } });
  if (!user) return next(unauthenticated());

  if (user.status === UserStatus.SUSPENDED) {
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date(), revokeReason: "suspended" },
    });
    return next(
      new AppError(403, "ACCOUNT_SUSPENDED", "This account has been suspended."),
    );
  }

  if (Date.now() - session.lastSeenAt.getTime() > LAST_SEEN_INTERVAL_MS) {
    await prisma.session.update({
      where: { id: session.id },
      data: { lastSeenAt: new Date() },
    });
  }

  req.auth = { userId: user.id, sessionId: session.id, role: user.role };
  next();
};
