import { Role } from "@prisma/client";
import type { RequestHandler } from "express";
import { prisma } from "../config/prisma.js";
import {
  ADMIN_CHALLENGE_COOKIE,
  DEVICE_CHALLENGE_COOKIE,
  DEVICE_COOKIE,
  readCookie,
  REFRESH_COOKIE,
} from "../lib/auth/cookies.js";
import { hashOpaqueToken, hashRefreshToken, verifyDeviceChallenge } from "../lib/auth/tokens.js";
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
 * The same, for a route that does not insist on a session.
 *
 * Mount it after `optionalAuth`. A signed-in caller is named and counted per
 * account; a visitor leaves the subject unset, which is the signal the
 * per-address limiter behind it watches for. The two limiters then divide the
 * traffic between them rather than both counting the same request.
 */
export const identifyOptionalAuthUser: RequestHandler = (req, _res, next) => {
  if (req.auth !== undefined) req.rateSubject = req.auth.userId;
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

/**
 * Marks a sign-in that comes from a device this account already knows.
 *
 * The problem it solves: a limit keyed on the email alone is a way to lock
 * the owner out of their own dashboard. The address is on the website, and
 * five wrong passwords every quarter of an hour — from anywhere, by anyone —
 * is enough to keep the one person who needs to get in from getting in.
 *
 * A device the account has signed in from before is given a bucket of its
 * own, with the same allowance. Everyone else keeps sharing the account's
 * bucket, so the limit still bites exactly where guessing happens. The
 * cookie is no credential, which is why it buys nothing on its own: it has
 * to match a row this account wrote on a sign-in that already succeeded.
 *
 * Runs after the per-IP guard, so a flood is turned away before it costs a
 * database lookup. Silent about what it finds, for the usual reason: the
 * answer must not depend on whether the address or the device was
 * recognised.
 */
export const identifyKnownAdminDevice: RequestHandler = async (req, _res, next) => {
  const deviceId = readCookie(req.cookies, DEVICE_COOKIE);
  if (!deviceId) return next();

  const body = req.body as { email?: unknown } | undefined;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : undefined;
  if (!email) return next();

  const deviceIdHash = hashOpaqueToken(deviceId);
  const known = await prisma.adminKnownDevice.findFirst({
    where: { deviceIdHash, user: { email, role: Role.OWNER } },
    select: { id: true },
  });

  if (known) req.knownAdminDeviceHash = deviceIdHash;
  next();
};
