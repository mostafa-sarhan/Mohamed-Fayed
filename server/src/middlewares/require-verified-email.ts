import type { RequestHandler } from "express";
import { prisma } from "../config/prisma.js";
import { getAuth } from "../types/request-auth.js";
import { AppError } from "../utils/app-error.js";

/**
 * Gates a route on a confirmed email address. Mount it after `requireAuth`.
 *
 * Read from the database rather than from anything the request carries, for
 * the same reason the role is: the access token lasts fifteen minutes, and
 * someone who confirms their address should not have to wait that long, nor
 * should a token minted before a change still speak for the state after it.
 *
 * NOT MOUNTED ANYWHERE YET. It is here for checkout: paying for a course with
 * an address nobody has proved means the receipt, the access link and every
 * later notice go to a mailbox that may belong to somebody else. The code the
 * client already knows how to show is the one thing that has to exist in
 * advance, so it ships with this stage rather than with that one.
 */
export const requireVerifiedEmail: RequestHandler = async (req, _res, next) => {
  const { userId } = getAuth(req);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { emailVerifiedAt: true },
  });

  if (!user) return next(new AppError(401, "UNAUTHENTICATED", "Sign in to continue."));

  if (user.emailVerifiedAt === null) {
    return next(
      new AppError(403, "EMAIL_NOT_VERIFIED", "Confirm your email address to continue."),
    );
  }

  next();
};
