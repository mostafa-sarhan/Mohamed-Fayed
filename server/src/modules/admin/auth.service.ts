import { Role, SessionKind, type User, UserStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { afterResponse } from "../../lib/after-response.js";
import { writeAuditLog } from "../../lib/audit.js";
import { adminNewDeviceMessage } from "../../lib/mail-templates.js";
import { sendQuietly } from "../../lib/mailer.js";
import { verifyAgainstDummyHash, verifyPassword } from "../../lib/password.js";
import { countRecoveryCodesLeft } from "../../lib/recovery-codes.js";
import {
  ADMIN_CHALLENGE_TTL_MS,
  createOpaqueToken,
  hashOpaqueToken,
  signAdminAccessToken,
} from "../../lib/tokens.js";
import {
  adminSignInFailed,
  type AdminRequestContext,
  type AdminSessionTokens,
  checkSecondFactor,
  createAdminSession,
  isOwnerUsable,
  setupIsComplete,
} from "./admin.service.js";
import {
  endSessionByRefreshToken,
  rotateRefreshToken,
  sessionEnded,
} from "../auth/auth.service.js";
import type { AuthContext } from "../auth/auth.service.js";

/**
 * The owner's two-step sign-in.
 *
 * Step one proves the password and produces a challenge; step two proves a
 * code and produces a session. Between the two the caller holds a cookie that
 * can do exactly one thing — offer a code for one account, five times — and
 * nothing else.
 */

/** How many codes may be wrong before the challenge dies. */
export const MAX_CODE_ATTEMPTS = 5;

export type LoginStarted = { step: "code" };

/**
 * Step one: the password.
 *
 * Every refusal is `adminSignInFailed()` and every path does the same amount
 * of work — a wrong address still verifies the submitted password against a
 * dummy hash, so "no such account" costs the same fifty milliseconds as "wrong
 * password". Without that, the owner's email address could be found by timing
 * alone.
 */
export async function startAdminLogin(
  input: { email: string; password: string },
  context: AdminRequestContext,
): Promise<{ result: LoginStarted; challengeToken: string }> {
  const user = await prisma.user.findUnique({ where: { email: input.email } });

  if (!user || user.passwordHash === null) {
    await verifyAgainstDummyHash(input.password);
    throw await refuse(user, "unknown_account", context);
  }

  if (!(await verifyPassword(user.passwordHash, input.password))) {
    throw await refuse(user, "wrong_password", context);
  }

  // Only now that the password is proven, so none of these can be used as a
  // question about an account whose password the asker does not have.
  if (user.role !== Role.OWNER || user.status !== UserStatus.ACTIVE) {
    throw await refuse(user, "not_the_owner", context);
  }

  const twoFactor = await prisma.adminTwoFactor.findUnique({ where: { userId: user.id } });
  if (!setupIsComplete(user, twoFactor)) {
    throw await refuse(user, "setup_unfinished", context);
  }

  const challenge = createOpaqueToken();
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    // Starting again puts the earlier attempt out of its misery. Otherwise a
    // challenge abandoned at the code step would stay live for five minutes,
    // each one carrying its own five attempts.
    await tx.adminSignInChallenge.updateMany({
      where: { userId: user.id, consumedAt: null },
      data: { consumedAt: now },
    });

    await tx.adminSignInChallenge.create({
      data: {
        userId: user.id,
        tokenHash: challenge.hash,
        expiresAt: new Date(now.getTime() + ADMIN_CHALLENGE_TTL_MS),
        deviceId: context.device.id,
        deviceLabel: context.device.label,
        ...(context.origin.ip === undefined ? {} : { ip: context.origin.ip }),
        ...(context.origin.userAgent === undefined
          ? {}
          : { userAgent: context.origin.userAgent }),
      },
    });
  });

  await writeAuditLog({
    action: "admin.login_password_ok",
    actorId: user.id,
    targetType: "User",
    targetId: user.id,
    meta: { deviceLabel: context.device.label },
    origin: context.origin,
  });

  return { result: { step: "code" }, challengeToken: challenge.token };
}

/** Records why a sign-in was refused, and returns the one answer to give. */
async function refuse(
  user: User | null,
  reason: string,
  context: AdminRequestContext,
): Promise<Error> {
  await writeAuditLog({
    action: "admin.login_failed",
    ...(user === null ? {} : { actorId: user.id, targetId: user.id }),
    targetType: "User",
    meta: { reason, deviceLabel: context.device.label },
    origin: context.origin,
  });
  return adminSignInFailed();
}

export type VerifyResult = {
  result: { ok: true; recoveryCodesLeft?: number };
  tokens: AdminSessionTokens;
};

/**
 * Step two: the code.
 *
 * The challenge has to be live, unspent, under its attempt limit, and held by
 * the same browser that proved the password — a challenge cookie copied to
 * another machine finds a device id that does not match and is worth nothing
 * there.
 */
export async function verifyAdminLogin(
  challengeToken: string | undefined,
  code: string,
  context: AdminRequestContext,
): Promise<VerifyResult> {
  if (!challengeToken) throw adminSignInFailed();

  const challenge = await prisma.adminSignInChallenge.findUnique({
    where: { tokenHash: hashOpaqueToken(challengeToken) },
  });

  if (
    !challenge ||
    challenge.consumedAt !== null ||
    challenge.expiresAt.getTime() <= Date.now() ||
    challenge.attempts >= MAX_CODE_ATTEMPTS ||
    challenge.deviceId !== context.device.id
  ) {
    throw adminSignInFailed();
  }

  const user = await prisma.user.findUnique({ where: { id: challenge.userId } });
  if (!user || !isOwnerUsable(user)) throw adminSignInFailed();

  const check = await checkSecondFactor(user.id, code);

  if (!check.ok) {
    // Counted first, then killed if that was the last one. Both in one
    // statement so two wrong codes arriving together cannot both read "four".
    const attempts = await prisma.adminSignInChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
      select: { attempts: true },
    });

    if (attempts.attempts >= MAX_CODE_ATTEMPTS) {
      await prisma.adminSignInChallenge.update({
        where: { id: challenge.id },
        data: { consumedAt: new Date() },
      });
      await writeAuditLog({
        action: "admin.login_challenge_failed",
        actorId: user.id,
        targetType: "User",
        targetId: user.id,
        meta: { reason: "too_many_codes", deviceLabel: context.device.label },
        origin: context.origin,
      });
    }

    throw adminSignInFailed();
  }

  // Spent before the session exists, and conditionally, so that two correct
  // requests with the same challenge produce one session.
  const spent = await prisma.adminSignInChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (spent.count === 0) throw adminSignInFailed();

  const tokens = await createAdminSession(user, context.device);

  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

  await writeAuditLog({
    action: "admin.login",
    actorId: user.id,
    targetType: "Session",
    targetId: tokens.sessionId,
    meta: {
      deviceLabel: context.device.label,
      usedRecoveryCode: check.usedRecoveryCode,
    },
    origin: context.origin,
  });

  await noticeNewDevice(user, context);

  return {
    result: {
      ok: true,
      // Only when one was spent: an ordinary sign-in has no business
      // reminding anyone how many codes are left.
      ...(check.usedRecoveryCode
        ? { recoveryCodesLeft: await countRecoveryCodesLeft(user.id) }
        : {}),
    },
    tokens,
  };
}

/**
 * Remembers the device, and writes to the owner if it is a new one.
 *
 * The email goes out after the response, like every other message this server
 * sends: a sign-in that worked must not fail, or wait, because a mail server
 * is slow. A failure is logged and goes no further — there is nobody to tell
 * who is not already signed in.
 */
async function noticeNewDevice(user: User, context: AdminRequestContext): Promise<void> {
  const deviceIdHash = hashOpaqueToken(context.device.id);

  const known = await prisma.adminKnownDevice.findUnique({
    where: { userId_deviceIdHash: { userId: user.id, deviceIdHash } },
  });

  if (known) {
    await prisma.adminKnownDevice.update({
      where: { id: known.id },
      data: { lastSeenAt: new Date(), label: context.device.label },
    });
    return;
  }

  await prisma.adminKnownDevice.create({
    data: { userId: user.id, deviceIdHash, label: context.device.label },
  });

  await writeAuditLog({
    action: "admin.new_device",
    actorId: user.id,
    targetType: "User",
    targetId: user.id,
    meta: { deviceLabel: context.device.label },
    origin: context.origin,
  });

  afterResponse("admin-new-device-email", () =>
    sendQuietly(
      "admin new device",
      adminNewDeviceMessage(user.email, {
        name: user.name,
        device: context.device.label,
        when: new Date(),
      }),
    ),
  );
}

/* -- keeping the session alive -------------------------------------------- */

export type AdminRefreshResult = {
  accessToken: string;
  /** Absent when a racing sibling already rotated; see rotateRefreshToken. */
  refreshToken?: string;
};

/**
 * Rotates an admin refresh token.
 *
 * The rotation, the grace window and the replay detection are the student
 * ones — same code, same guarantees. Only the token minted at the end differs,
 * and the fact that the session's expiry does not move.
 */
export async function refreshAdminSession(
  presentedToken: string,
  context: AuthContext,
): Promise<AdminRefreshResult> {
  const { session, user, refreshToken } = await rotateRefreshToken(
    presentedToken,
    SessionKind.ADMIN,
    context,
  );

  // The guard would catch this on the next request anyway, but there is no
  // reason to hand out a fresh token to an account that is no longer the
  // owner.
  if (!isOwnerUsable(user)) throw sessionEnded();

  return {
    accessToken: await signAdminAccessToken({ sub: user.id, sid: session.id }),
    ...(refreshToken === undefined ? {} : { refreshToken }),
  };
}

export async function logoutAdmin(
  presentedToken: string | undefined,
  context: AuthContext,
): Promise<void> {
  await endSessionByRefreshToken(presentedToken, SessionKind.ADMIN, "admin.logout", context);
}
