import type { User } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { displayName } from "../../../lib/display-name.js";
import { afterResponse } from "../../../lib/after-response.js";
import { writeAuditLog } from "../../../lib/audit.js";
import { activeAdminSessions } from "../../../lib/auth/devices.js";
import {
  adminPasswordChangedMessage,
  adminRecoveryCodesMessage,
  adminTotpRotatedMessage,
} from "../../../lib/mail/mail-templates.js";
import { sendQuietly } from "../../../lib/mail/mailer.js";
import {
  assertUsablePassword,
  passwordRejected,
  REUSED_PASSWORD_MESSAGE,
} from "../../../lib/auth/admin-password.js";
import { hashPassword, verifyPassword } from "../../../lib/auth/password.js";
import { countRecoveryCodesLeft, replaceRecoveryCodes } from "../../../lib/auth/recovery-codes.js";
import { createTotpSecret, otpauthUrl, qrDataUrl } from "../../../lib/auth/totp.js";
import { AppError } from "../../../utils/app-error.js";
import {
  type AdminActionContext,
  noPendingTotp,
  requireFreshCode,
  storePendingSecret,
  twoFactorRow,
  usablePendingSecret,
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
    // The owner's own account has a name; this falls back all the same, so
    // the type the dashboard reads is the type the column has.
    name: displayName(user),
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

  assertUsablePassword("newPassword", input.newPassword, user);

  // Against the stored hash rather than against `currentPassword`, so that
  // changing the password to the one already in use is refused however the
  // request is put together — including when the current one is sent wrong on
  // purpose to slip the comparison.
  if (await verifyPassword(user.passwordHash, input.newPassword)) {
    throw passwordRejected("newPassword", REUSED_PASSWORD_MESSAGE);
  }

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

    // A challenge is half a sign-in that the old password bought. Leaving one
    // open would mean the person who prompted this change still has five
    // minutes and five guesses at a code, with the password they were not
    // supposed to have any more.
    await tx.adminSignInChallenge.updateMany({
      where: { userId, consumedAt: null },
      data: { consumedAt: now },
    });

    // And a secret scanned but never confirmed. Whoever started that move had
    // the password; they should not be able to finish it with the new one in
    // place.
    await tx.adminTwoFactor.updateMany({
      where: { userId },
      data: { pendingSecretEncrypted: null, pendingStartedAt: null, pendingLastUsedStep: null },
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
        name: displayName(user),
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

  const user = await loadOwner(userId);
  const now = new Date();
  const recoveryCodes = await prisma.$transaction((tx) => replaceRecoveryCodes(tx, userId));

  await writeAuditLog({
    action: "admin.recovery_codes_regenerated",
    actorId: userId,
    targetType: "User",
    targetId: userId,
    meta: { deviceLabel: context.device.label },
    origin: context.origin,
  });

  // The codes themselves are not in it, and could not be: only their hashes
  // are kept. The owner is being told that the old list stopped working.
  afterResponse("admin-recovery-codes-email", () =>
    sendQuietly(
      "admin recovery codes replaced",
      adminRecoveryCodesMessage(user.email, {
        name: displayName(user),
        device: context.device.label,
        when: now,
      }),
    ),
  );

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
): Promise<{ ok: true; revokedSessions: number }> {
  const row = await twoFactorRow(userId);

  // Stale counts as absent, and says so in the same words: the page's job is
  // to start the move again, which is what NO_PENDING_TOTP tells it to do.
  const pending = usablePendingSecret(row);
  if (!pending) throw noPendingTotp();

  // Through the same gate as everything else, against the pending secret and
  // with recovery codes refused: the only thing that proves the new phone has
  // the secret is a code from it.
  const check = await requireFreshCode(context, code, {
    pendingSecret: pending,
    allowRecoveryCode: false,
  });

  const now = new Date();
  const user = await loadOwner(userId);

  const revokedSessions = await prisma.$transaction(async (tx) => {
    // Conditional on the secret still being the one just proved, so two
    // confirms arriving together promote one secret, not two.
    const promoted = await tx.adminTwoFactor.updateMany({
      where: { userId, pendingSecretEncrypted: pending },
      data: {
        secretEncrypted: pending,
        pendingSecretEncrypted: null,
        pendingStartedAt: null,
        pendingLastUsedStep: null,
        // The step the new app's code spent, carried over to the live secret
        // so that code cannot be replayed now that it is the live one.
        ...(check.usedRecoveryCode ? {} : { lastUsedStep: check.timeStep }),
        enabledAt: now,
      },
    });

    if (promoted.count === 0) throw noPendingTotp();

    // The old phone may be exactly what was lost. Every other session was
    // opened with the app that is being retired, so they go with it; this one
    // stays, because the person using it has just proved they hold the new
    // phone.
    const result = await tx.session.updateMany({
      where: { ...activeAdminSessions(userId), id: { not: context.sessionId } },
      data: { revokedAt: now, revokeReason: "totp_rotated" },
    });

    return result.count;
  });

  await writeAuditLog({
    action: "admin.totp_rotated",
    actorId: userId,
    targetType: "User",
    targetId: userId,
    meta: { deviceLabel: context.device.label, revokedSessions },
    origin: context.origin,
  });

  afterResponse("admin-totp-rotated-email", () =>
    sendQuietly(
      "admin authenticator moved",
      adminTotpRotatedMessage(user.email, {
        name: displayName(user),
        device: context.device.label,
        when: now,
      }),
    ),
  );

  // The recovery codes are left alone on purpose: they are the way back in
  // when the phone is gone, and silently invalidating them while swapping
  // phones is how someone ends up locked out holding a list that no longer
  // works.
  return { ok: true, revokedSessions };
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
