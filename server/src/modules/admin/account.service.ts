import type { User } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { afterResponse } from "../../lib/after-response.js";
import { writeAuditLog } from "../../lib/audit.js";
import { activeAdminSessions } from "../../lib/devices.js";
import { adminPasswordChangedMessage } from "../../lib/mail-templates.js";
import { sendQuietly } from "../../lib/mailer.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
import { countRecoveryCodesLeft, replaceRecoveryCodes } from "../../lib/recovery-codes.js";
import { createTotpSecret, otpauthUrl, qrDataUrl } from "../../lib/totp.js";
import { AppError } from "../../utils/app-error.js";
import {
  type AdminActionContext,
  noPendingTotp,
  requireFreshCode,
  storePendingSecret,
  twoFactorRow,
} from "./admin.service.js";
import type { TotpEnrolment } from "./setup.service.js";

/**
 * What the owner can do to their own credentials once signed in.
 *
 * Every one of these actions is a lock change, so every one of them asks for
 * the authenticator app again, and every one of them leaves an audit row.
 */

/** One answer for a wrong current password. */
function badPassword(): AppError {
  return new AppError(401, "INVALID_CREDENTIALS", "That password is not right.");
}

async function loadOwner(userId: string): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  // The guard has already established this account exists and is the owner;
  // if the row has gone since, the session is no longer worth anything.
  if (!user) throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
  return user;
}

/* -- the overview --------------------------------------------------------- */

export type AdminAccount = {
  name: string;
  email: string;
  passwordChangedAt: Date | null;
  totpEnabledAt: Date | null;
  recoveryCodesLeft: number;
};

export async function adminAccount(userId: string): Promise<AdminAccount> {
  const user = await loadOwner(userId);
  const twoFactor = await prisma.adminTwoFactor.findUnique({ where: { userId } });

  return {
    name: user.name,
    email: user.email,
    passwordChangedAt: user.passwordChangedAt,
    totpEnabledAt: twoFactor?.enabledAt ?? null,
    recoveryCodesLeft: await countRecoveryCodesLeft(userId),
  };
}

/* -- the password --------------------------------------------------------- */

/**
 * Changes the dashboard password.
 *
 * Three things have to be true: a code, the current password, and a new one
 * that passes the rules. The current password is checked even though the
 * caller is already signed in — a session proves who opened it, and this is
 * the one action where that is not enough.
 *
 * Every other admin session is revoked. If the reason for changing the
 * password is that someone else has it, leaving their session running would
 * make the change ceremonial.
 */
export async function changeAdminPassword(
  userId: string,
  input: { currentPassword: string; newPassword: string; code: string },
  context: AdminActionContext,
): Promise<{ ok: true; revokedSessions: number }> {
  await requireFreshCode(context, input.code);

  const user = await loadOwner(userId);
  if (user.passwordHash === null) throw badPassword();
  if (!(await verifyPassword(user.passwordHash, input.currentPassword))) throw badPassword();

  const passwordHash = await hashPassword(input.newPassword);
  const now = new Date();

  const revoked = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: { passwordHash, passwordChangedAt: now },
    });

    const result = await tx.session.updateMany({
      where: {
        ...activeAdminSessions(userId),
        id: { not: context.sessionId },
      },
      data: { revokedAt: now, revokeReason: "password_changed" },
    });

    return result.count;
  });

  await writeAuditLog({
    action: "admin.password_changed",
    actorId: userId,
    targetType: "User",
    targetId: userId,
    meta: { revokedSessions: revoked, deviceLabel: context.device.label },
    origin: context.origin,
  });

  afterResponse("admin-password-changed-email", () =>
    sendQuietly(
      "admin password changed",
      adminPasswordChangedMessage(user.email, {
        name: user.name,
        device: context.device.label,
        when: now,
      }),
    ),
  );

  return { ok: true, revokedSessions: revoked };
}

/* -- recovery codes ------------------------------------------------------- */

/**
 * Issues ten new codes and destroys the old ones.
 *
 * Returned once. There is no endpoint that reads them back, because there is
 * nothing to read back: only hashes are kept.
 */
export async function regenerateRecoveryCodes(
  userId: string,
  code: string,
  context: AdminActionContext,
): Promise<{ recoveryCodes: string[] }> {
  await requireFreshCode(context, code);

  const recoveryCodes = await prisma.$transaction((tx) => replaceRecoveryCodes(tx, userId));

  await writeAuditLog({
    action: "admin.recovery_codes_regenerated",
    actorId: userId,
    targetType: "User",
    targetId: userId,
    meta: { deviceLabel: context.device.label },
    origin: context.origin,
  });

  return { recoveryCodes };
}

/* -- moving to a new phone ------------------------------------------------ */

/**
 * Starts the move: a new secret, stored as pending.
 *
 * The old app keeps working the whole time. That is the point of a pending
 * secret — if the new phone is dropped between scanning and confirming, the
 * owner has lost nothing.
 */
export async function startTotpRotation(
  userId: string,
  input: { password: string; code: string },
  context: AdminActionContext,
): Promise<TotpEnrolment> {
  // The code first, as the password route does it, and for the reason that
  // matters more than ordering usually does: `requireFreshCode` is what
  // spends one of the five attempts. Checking the password ahead of it means
  // a wrong password returns before anything is counted — so whoever holds a
  // stolen session can sit here guessing passwords for as long as they like,
  // with one valid code, and never meet the lock that exists to stop them.
  await requireFreshCode(context, input.code);

  const user = await loadOwner(userId);
  if (user.passwordHash === null) throw badPassword();
  if (!(await verifyPassword(user.passwordHash, input.password))) throw badPassword();

  const secret = createTotpSecret();
  await storePendingSecret(userId, secret);

  await writeAuditLog({
    action: "admin.totp_rotation_started",
    actorId: userId,
    targetType: "User",
    targetId: userId,
    meta: { deviceLabel: context.device.label },
    origin: context.origin,
  });

  const url = otpauthUrl(user.email, secret);
  return { otpauthUrl: url, qrDataUrl: await qrDataUrl(url), secret };
}

/**
 * Finishes the move.
 *
 * The code must come from the *new* app: that is the proof the new phone has
 * the secret, and until it arrives nothing changes. A code from the old app
 * fails here — which looks like a refusal but is the check doing its job.
 */
export async function confirmTotpRotation(
  userId: string,
  code: string,
  context: AdminActionContext,
): Promise<{ ok: true }> {
  const row = await twoFactorRow(userId);
  if (!row.pendingSecretEncrypted) throw noPendingTotp();

  // Through the same gate as everything else, against the pending secret and
  // with recovery codes refused: the only thing that proves the new phone has
  // the secret is a code from it.
  await requireFreshCode(context, code, {
    pendingSecret: row.pendingSecretEncrypted,
    allowRecoveryCode: false,
  });

  await prisma.adminTwoFactor.update({
    where: { userId },
    data: {
      secretEncrypted: row.pendingSecretEncrypted,
      pendingSecretEncrypted: null,
      pendingStartedAt: null,
      enabledAt: new Date(),
      // lastUsedStep was written by the check above, and must not be undone
      // here: that is what stops the confirming code being replayed.
    },
  });

  await writeAuditLog({
    action: "admin.totp_rotated",
    actorId: userId,
    targetType: "User",
    targetId: userId,
    meta: { deviceLabel: context.device.label },
    origin: context.origin,
  });

  // The recovery codes are left alone on purpose: they are the way back in
  // when the phone is gone, and silently invalidating them while swapping
  // phones is how someone ends up locked out holding a list that no longer
  // works.
  return { ok: true };
}

/* -- sessions ------------------------------------------------------------- */

export type AdminSessionSummary = {
  id: string;
  device: string;
  createdAt: Date;
  lastSeenAt: Date;
  isCurrent: boolean;
};

export async function listAdminSessions(
  userId: string,
  currentSessionId: string,
): Promise<AdminSessionSummary[]> {
  const sessions = await prisma.session.findMany({
    where: activeAdminSessions(userId),
    orderBy: { lastSeenAt: "desc" },
    // Named one by one rather than taking the row: nothing in this list may
    // be a token hash, and a `select` is the only way to make that a rule
    // rather than a habit.
    select: { id: true, deviceLabel: true, createdAt: true, lastSeenAt: true },
  });

  return sessions.map((session) => ({
    id: session.id,
    device: session.deviceLabel,
    createdAt: session.createdAt,
    lastSeenAt: session.lastSeenAt,
    isCurrent: session.id === currentSessionId,
  }));
}

/**
 * Revokes one other session.
 *
 * Not the current one: signing yourself out belongs on the sign-out button,
 * and a list where one row ends the session you are reading it in is a trap.
 */
export async function revokeAdminSession(
  userId: string,
  sessionId: string,
  context: AdminActionContext,
): Promise<{ ok: true }> {
  if (sessionId === context.sessionId) {
    throw new AppError(
      400,
      "CANNOT_REVOKE_CURRENT",
      "Use sign out to end the session you are using.",
    );
  }

  const revoked = await prisma.session.updateMany({
    where: { ...activeAdminSessions(userId), id: sessionId },
    data: { revokedAt: new Date(), revokeReason: "revoked_by_owner" },
  });

  // The same answer whether the id was someone else's session or nothing at
  // all: this endpoint is not a way to ask which session ids exist.
  if (revoked.count === 0) {
    throw new AppError(404, "NOT_FOUND", "Not found");
  }

  await writeAuditLog({
    action: "admin.session_revoked",
    actorId: userId,
    targetType: "Session",
    targetId: sessionId,
    origin: context.origin,
  });

  return { ok: true };
}

export async function revokeOtherAdminSessions(
  userId: string,
  context: AdminActionContext,
): Promise<{ ok: true; revokedSessions: number }> {
  const revoked = await prisma.session.updateMany({
    where: { ...activeAdminSessions(userId), id: { not: context.sessionId } },
    data: { revokedAt: new Date(), revokeReason: "revoked_by_owner" },
  });

  await writeAuditLog({
    action: "admin.sessions_revoked",
    actorId: userId,
    targetType: "User",
    targetId: userId,
    meta: { revokedSessions: revoked.count },
    origin: context.origin,
  });

  return { ok: true, revokedSessions: revoked.count };
}
