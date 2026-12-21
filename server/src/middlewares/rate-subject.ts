import type { RequestHandler } from "express";
import { prisma } from "../config/prisma.js";
import {
  ADMIN_CHALLENGE_COOKIE,
  DEVICE_CHALLENGE_COOKIE,
  readCookie,
  REFRESH_COOKIE,
} from "../lib/cookies.js";
import { hashOpaqueToken, hashRefreshToken, verifyDeviceChallenge } from "../lib/tokens.js";
import { getAuth } from "../types/request-auth.js";
import "../types/request-subject.js";

/**
 * Works out which session a refresh belongs to, for the limiter behind it.
 *
 * Matches the previous hash as well as the current one, so the two sides of a
 * rotation count against the same session: during the grace window a tab can
 * legitimately present either, and they are one session, not two.
 *
 * Deliberately silent about failure. It decides what to count, not whether to
 * answer — an unknown token is the controller's business, and saying anything
 * here would make this a way to test whether a token exists.
 */
export const identifyRefreshSession: RequestHandler = async (req, _res, next) => {
  const presented = readCookie(req.cookies, REFRESH_COOKIE);
  if (!presented) return next();

  const hash = hashRefreshToken(presented);
  const session = await prisma.session.findFirst({
    where: { OR: [{ refreshTokenHash: hash }, { previousRefreshTokenHash: hash }] },
    select: { id: true },
  });

  if (session) req.rateSubject = session.id;
  next();
};

/**
 * Works out which account is resolving a device limit, from the challenge.
 *
 * No database at all: the challenge is a signed token, so verifying it is
 * enough to know whose request this is. That keeps the limiter in front of
 * the work rather than behind it.
 */
export const identifyChallengeUser: RequestHandler = async (req, _res, next) => {
  const challenge = readCookie(req.cookies, DEVICE_CHALLENGE_COOKIE);
  if (!challenge) return next();

  const claims = await verifyDeviceChallenge(challenge);
  if (claims) req.rateSubject = claims.sub;
  next();
};

/**
 * Hands the signed-in user's id to the limiter behind it.
 *
 * Mount it after `requireAuth`, which is where the id comes from — the
 * database, not the token's word for it. Unlike the other two this one cannot
 * fail: if it is reached at all, there is a session.
 */
export const identifyAuthUser: RequestHandler = (req, _res, next) => {
  req.rateSubject = getAuth(req).userId;
  next();
};

/**
 * Names the account behind an admin sign-in challenge, so the code-verify
 * limit counts per owner rather than per challenge.
 *
 * Nothing is refused here. A missing or unrecognised challenge leaves the
 * subject unset, the limiter skips, and the handler gives the one generic
 * refusal — the limiter must not become a way to ask whether a challenge
 * cookie is real.
 */
export const identifyAdminChallenge: RequestHandler = async (req, _res, next) => {
  const token = readCookie(req.cookies, ADMIN_CHALLENGE_COOKIE);
  if (!token) return next();

  const challenge = await prisma.adminSignInChallenge.findUnique({
    where: { tokenHash: hashOpaqueToken(token) },
    select: { userId: true },
  });

  if (challenge) req.rateSubject = challenge.userId;
  next();
};
