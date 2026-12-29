import { UserStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";
import { writeAuditLog, type RequestOrigin } from "../../../lib/audit.js";
import type { Device } from "../../../lib/auth/device.js";
import {
  activeSessions,
  cooldownEndsAt,
  DEVICE_LIMIT,
  deviceCooldownError,
  DeviceLimitError,
  offerOrder,
  recordDeviceAttempt,
  removalsInWindow,
} from "../../../lib/auth/devices.js";
import { verifyDeviceChallenge } from "../../../lib/auth/tokens.js";
import { AppError } from "../../../utils/app-error.js";
import { createSessionRow, otherActiveSessions, type AuthContext, type AuthResult } from "./auth/index.js";

/** One row of the signed-in device list. */
export type DeviceEntry = {
  id: string;
  label: string;
  lastSeenAt: Date;
  createdAt: Date;
  /** True for the device asking the question. */
  current: boolean;
};

/**
 * The same answer whether the session belongs to someone else or does not
 * exist. Separate ones would turn this into a way to probe for session ids.
 */
function deviceNotFound(): AppError {
  return new AppError(404, "DEVICE_NOT_FOUND", "That device is not signed in.");
}

export async function listDevices(userId: string, currentSessionId: string): Promise<DeviceEntry[]> {
  const sessions = await prisma.session.findMany({
    where: activeSessions(userId),
    orderBy: { lastSeenAt: "desc" },
  });

  return sessions.map((session) => ({
    id: session.id,
    label: session.deviceLabel,
    lastSeenAt: session.lastSeenAt,
    createdAt: session.createdAt,
    current: session.id === currentSessionId,
  }));
}

/**
 * Throws when this week's three removals are already spent.
 *
 * Reads the removal rows rather than a field on the user, because the
 * allowance is a rolling count and a single timestamp cannot hold one. Takes
 * the client so it can be run against a transaction — which, for
 * `removeDevice`, is the only reading of it that means anything: asked
 * outside the lock it is a guess two requests can both pass.
 */
async function assertAllowanceLeft(
  client: Pick<typeof prisma, "deviceRemoval">,
  userId: string,
): Promise<void> {
  const retryAt = cooldownEndsAt(await removalsInWindow(client, userId));
  if (retryAt) throw deviceCooldownError(retryAt);
}

/**
 * Notes that one of the three has been spent.
 *
 * Inside the caller's transaction on purpose, unlike `recordDeviceAttempt`
 * next door: that one records refusals, which must survive the rollback that
 * caused them. This one records a removal that happened, and if the removal
 * rolls back so must its row — otherwise the student is charged for a device
 * that is still signed in.
 */
async function recordRemoval(
  tx: Pick<typeof prisma, "deviceRemoval">,
  userId: string,
  sessionId: string,
  via: "device_list" | "challenge",
): Promise<void> {
  await tx.deviceRemoval.create({ data: { userId, sessionId, via } });
}

/**
 * Signs a device out from the device list, for someone already signed in.
 *
 * Not a way to end your own session — that is what logging out is, and it
 * carries no cooldown. Spending the one device change you get every week on
 * the browser you are holding would be a trap.
 */
export async function removeDevice(
  userId: string,
  sessionId: string,
  currentSessionId: string,
  context: AuthContext,
): Promise<void> {
  if (sessionId === currentSessionId) {
    throw new AppError(400, "USE_LOGOUT", "Sign out to end the session on this device.");
  }

  let removedLabel = "";

  try {
    await prisma.$transaction(async (tx) => {
      /*
       * The student's own row, locked, before anything is read from it.
       *
       * The cooldown used to be checked out here, before the transaction
       * opened, and that is exactly as strong as no cooldown at all when two
       * requests arrive together: both read the same `lastDeviceRemovalAt`,
       * both found it clear, and both went on to revoke a *different*
       * device, so one allowance paid for two removals. The second request
       * now waits at this line until the first has committed, and then reads
       * what the first wrote.
       *
       * `FOR UPDATE` on the user rather than on the sessions, because the
       * allowance belongs to the account: the two requests are not fighting
       * over one row, they are spending one week's change twice. It is the
       * same lock, on the same row, that `resolveDeviceLimit` below takes
       * for the same reason.
       */
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE
      `;
      if (!locked[0]) throw deviceNotFound();

      await assertAllowanceLeft(tx, userId);

      const target = await tx.session.findFirst({
        where: { ...activeSessions(userId), id: sessionId },
      });
      if (!target) throw deviceNotFound();
      removedLabel = target.deviceLabel;

      const revoked = await tx.session.updateMany({
        where: { ...activeSessions(userId), id: sessionId },
        data: { revokedAt: new Date(), revokeReason: "device_removed" },
      });
      // Someone else got there first between the read and the write.
      if (revoked.count === 0) throw deviceNotFound();

      await recordRemoval(tx, userId, sessionId, "device_list");

      /*
       * Still written, though nothing gates on it any more: it is what the
       * owner's student page shows as "last changed a device". Taking a
       * column away from a live database to replace it with a query over the
       * new table would buy nothing.
       */
      await tx.user.update({
        where: { id: userId },
        data: { lastDeviceRemovalAt: new Date() },
      });
    });
  } catch (error) {
    /*
     * The refusal is recorded out here, after the transaction has rolled
     * back, which is the only place it can be: a row written inside would go
     * back with it. Same arrangement as `recordDeviceAttempt`'s own note.
     */
    if (error instanceof AppError && error.code === "DEVICE_COOLDOWN") {
      await recordDeviceAttempt({
        userId,
        device: context.device,
        origin: context.origin,
        outcome: "COOLDOWN",
      });
      await writeAuditLog({
        action: "auth.device_cooldown",
        actorId: userId,
        targetType: "Session",
        targetId: sessionId,
        meta: { deviceLabel: context.device.label },
        origin: context.origin,
      });
    }
    throw error;
  }

  await writeAuditLog({
    action: "auth.device_removed",
    actorId: userId,
    targetType: "Session",
    targetId: sessionId,
    meta: { deviceLabel: removedLabel, via: "device_list" },
    origin: context.origin,
  });
}

/**
 * Trades one signed-out device for a session on this one.
 *
 * Reached only with a challenge cookie, which is minted exactly where a
 * sign-in was refused for the limit. That is what makes this safe to leave
 * unauthenticated: it proves the credentials were already checked on this
 * browser minutes ago, without handing out a session that could do anything
 * else in the meantime.
 */
export async function resolveDeviceLimit(
  challenge: string | undefined,
  sessionId: string,
  device: Device,
  context: AuthContext,
): Promise<AuthResult> {
  const expired = (): AppError =>
    new AppError(401, "CHALLENGE_EXPIRED", "That took too long. Please sign in again.");

  if (!challenge) throw expired();

  const claims = await verifyDeviceChallenge(challenge);
  if (!claims) throw expired();

  // The challenge belongs to the browser it was issued to. Without this, a
  // copied cookie would work from anywhere.
  if (claims.did !== device.id) throw expired();

  const user = await prisma.user.findUnique({ where: { id: claims.sub } });
  if (!user) throw expired();

  if (user.status === UserStatus.SUSPENDED) {
    throw new AppError(403, "ACCOUNT_SUSPENDED", "This account has been suspended.");
  }

  try {
    /*
     * Checked here as well as inside the transaction below, so the refusal
     * and its two log rows happen before anything is written. The one that
     * decides is the one under the lock.
     */
    await assertAllowanceLeft(prisma, user.id);
  } catch (error) {
    await recordDeviceAttempt({
      userId: user.id,
      device,
      origin: context.origin,
      outcome: "COOLDOWN",
    });
    await writeAuditLog({
      action: "auth.device_cooldown",
      actorId: user.id,
      targetType: "User",
      targetId: user.id,
      meta: { deviceLabel: device.label },
      origin: context.origin,
    });
    throw error;
  }

  let removedLabel = "";

  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

    // Again, now that nobody else can be spending the same allowance.
    await assertAllowanceLeft(tx, user.id);

    const target = await tx.session.findFirst({
      where: { ...activeSessions(user.id), id: sessionId },
    });
    if (!target) throw deviceNotFound();
    removedLabel = target.deviceLabel;

    await tx.session.updateMany({
      where: { id: target.id },
      data: { revokedAt: new Date(), revokeReason: "device_removed" },
    });

    // Checked again inside the lock: another device may have signed in while
    // this page was open, and giving up a slot must not mean ending up over
    // the limit anyway.
    const others = await otherActiveSessions(tx, user.id, device.id);
    if (others.length >= DEVICE_LIMIT) {
      throw new DeviceLimitError(
        user.id,
        offerOrder(others, device.label).slice(0, DEVICE_LIMIT),
      );
    }

    await tx.session.updateMany({
      where: { ...activeSessions(user.id), deviceId: device.id },
      data: { revokedAt: new Date(), revokeReason: "replaced" },
    });

    await recordRemoval(tx, user.id, target.id, "challenge");

    await tx.user.update({
      where: { id: user.id },
      data: { lastDeviceRemovalAt: new Date(), lastLoginAt: new Date() },
    });

    return createSessionRow(tx, user, device);
  });

  await recordDeviceAttempt({
    userId: user.id,
    device,
    origin: context.origin,
    outcome: "RESOLVED",
  });

  await writeAuditLog({
    action: "auth.device_removed",
    actorId: user.id,
    targetType: "Session",
    targetId: sessionId,
    meta: { deviceLabel: removedLabel, via: "challenge", replacedBy: device.label },
    origin: context.origin,
  });

  return result;
}

/* -- resetting an account, for the owner --------------------------------- */

/**
 * Clears an account's devices and its cooldown.
 *
 * Both halves matter and the second is the one people forget: revoking the
 * sessions alone leaves the seven-day wait running, so the student is signed
 * out *and* unable to sign in on a new device — the opposite of the help
 * being offered.
 *
 * Reached from the owner's student page, which passes the real request
 * origin; the default is for a call from a script, where there is none.
 */
export async function resetDevices(
  userId: string,
  actorId: string,
  origin: RequestOrigin = {},
): Promise<number> {
  const revoked = await prisma.$transaction(async (tx) => {
    const result = await tx.session.updateMany({
      where: { ...activeSessions(userId), revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "admin_reset" },
    });

    /*
     * The allowance goes back with the sessions, for the same reason the old
     * timestamp did: revoking the sessions alone leaves the student signed
     * out *and* unable to sign in anywhere, which is the opposite of the help
     * the owner just offered. The rows are deleted rather than ignored, so
     * the count means one thing everywhere.
     */
    await tx.deviceRemoval.deleteMany({ where: { userId } });
    await tx.user.update({ where: { id: userId }, data: { lastDeviceRemovalAt: null } });
    return result.count;
  });

  await writeAuditLog({
    action: "auth.devices_reset",
    actorId,
    targetType: "User",
    targetId: userId,
    meta: { revokedSessions: revoked },
    origin,
  });

  return revoked;
}

