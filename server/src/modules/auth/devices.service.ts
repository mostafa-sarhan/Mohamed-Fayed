import { Role, UserStatus, type User } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { writeAuditLog } from "../../lib/audit.js";
import type { Device } from "../../lib/device.js";
import {
  activeSessions,
  cooldownEndsAt,
  DEVICE_LIMIT,
  deviceCooldownError,
  DeviceLimitError,
  recordDeviceAttempt,
  toDeviceSummary,
} from "../../lib/devices.js";
import { verifyDeviceChallenge } from "../../lib/tokens.js";
import { AppError } from "../../utils/app-error.js";
import { createSessionRow, otherActiveSessions, type AuthContext, type AuthResult } from "./auth.service.js";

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

/** Throws when the account is still inside its seven-day cooldown. */
function assertOutOfCooldown(user: User): void {
  const retryAt = cooldownEndsAt(user.lastDeviceRemovalAt);
  if (retryAt) throw deviceCooldownError(retryAt);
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

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw deviceNotFound();

  const target = await prisma.session.findFirst({
    where: { ...activeSessions(userId), id: sessionId },
  });
  if (!target) throw deviceNotFound();

  try {
    assertOutOfCooldown(user);
  } catch (error) {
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
    throw error;
  }

  await prisma.$transaction(async (tx) => {
    const revoked = await tx.session.updateMany({
      where: { ...activeSessions(userId), id: sessionId },
      data: { revokedAt: new Date(), revokeReason: "device_removed" },
    });
    // Someone else got there first between the read and the write.
    if (revoked.count === 0) throw deviceNotFound();

    await tx.user.update({
      where: { id: userId },
      data: { lastDeviceRemovalAt: new Date() },
    });
  });

  await writeAuditLog({
    action: "auth.device_removed",
    actorId: userId,
    targetType: "Session",
    targetId: sessionId,
    meta: { deviceLabel: target.deviceLabel, via: "device_list" },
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
    assertOutOfCooldown(user);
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
      throw new DeviceLimitError(user.id, others.slice(0, DEVICE_LIMIT).map(toDeviceSummary));
    }

    await tx.session.updateMany({
      where: { ...activeSessions(user.id), deviceId: device.id },
      data: { revokedAt: new Date(), revokeReason: "replaced" },
    });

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

/* -- for the owner's screens, which do not exist yet ---------------------- */

export type DeviceStats = {
  /** Distinct devices seen, whether they got a session or were turned away. */
  distinctDevices: number;
  refusedAttempts: number;
  lastAttemptAt: Date | null;
};

function since(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/**
 * How many devices one account has been used from lately.
 *
 * Counts sessions and refused attempts together on purpose: an account being
 * passed around shows up as refusals, not sessions, because the limit is
 * exactly what stopped those sessions existing.
 */
export async function getDeviceStats(userId: string, sinceDays = 30): Promise<DeviceStats> {
  const from = since(sinceDays);

  const [sessions, attempts, refusedAttempts, latest] = await Promise.all([
    prisma.session.findMany({
      where: { userId, createdAt: { gte: from } },
      select: { deviceId: true },
      distinct: ["deviceId"],
    }),
    prisma.deviceAttempt.findMany({
      where: { userId, createdAt: { gte: from } },
      select: { deviceId: true },
      distinct: ["deviceId"],
    }),
    prisma.deviceAttempt.count({ where: { userId, createdAt: { gte: from }, outcome: "REFUSED" } }),
    prisma.deviceAttempt.findFirst({
      where: { userId, createdAt: { gte: from } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);

  const distinct = new Set([
    ...sessions.map((row) => row.deviceId),
    ...attempts.map((row) => row.deviceId),
  ]);

  return {
    distinctDevices: distinct.size,
    refusedAttempts,
    lastAttemptAt: latest?.createdAt ?? null,
  };
}

export type DeviceUsageRow = {
  userId: string;
  email: string;
  name: string;
  distinctDevices: number;
  refusedAttempts: number;
  lastAttemptAt: Date | null;
};

/**
 * The accounts used from the most devices, for the owner's suspicious-devices
 * view. Not on a route yet — the admin side comes later.
 */
export async function listUsersByDeviceUsage(options: {
  sinceDays?: number;
  minDistinctDevices?: number;
} = {}): Promise<DeviceUsageRow[]> {
  const from = since(options.sinceDays ?? 30);
  const minimum = options.minDistinctDevices ?? DEVICE_LIMIT + 1;

  // One pass over both tables: a device that was refused never became a
  // session, so neither table alone is the answer.
  return prisma.$queryRaw<DeviceUsageRow[]>`
    SELECT
      u."id"    AS "userId",
      u."email" AS "email",
      u."name"  AS "name",
      COUNT(DISTINCT seen."deviceId")::int AS "distinctDevices",
      COALESCE(SUM(CASE WHEN seen."outcome" = 'REFUSED' THEN 1 ELSE 0 END), 0)::int
        AS "refusedAttempts",
      MAX(seen."attemptAt") AS "lastAttemptAt"
    FROM (
      SELECT "userId", "deviceId", NULL::text AS "outcome", NULL::timestamp AS "attemptAt"
      FROM "Session" WHERE "createdAt" >= ${from}
      UNION ALL
      SELECT "userId", "deviceId", "outcome"::text, "createdAt"
      FROM "DeviceAttempt" WHERE "createdAt" >= ${from}
    ) AS seen
    JOIN "User" u ON u."id" = seen."userId"
    WHERE u."role" = ${Role.STUDENT}::"Role"
    GROUP BY u."id", u."email", u."name"
    HAVING COUNT(DISTINCT seen."deviceId") >= ${minimum}
    ORDER BY "distinctDevices" DESC, "refusedAttempts" DESC
  `;
}

/**
 * Clears an account's devices and its cooldown, for support to use when
 * someone is genuinely locked out. Not on a route yet.
 */
export async function resetDevices(userId: string, actorId: string): Promise<number> {
  const revoked = await prisma.$transaction(async (tx) => {
    const result = await tx.session.updateMany({
      where: { ...activeSessions(userId), revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "admin_reset" },
    });

    await tx.user.update({ where: { id: userId }, data: { lastDeviceRemovalAt: null } });
    return result.count;
  });

  await writeAuditLog({
    action: "auth.devices_reset",
    actorId,
    targetType: "User",
    targetId: userId,
    meta: { revokedSessions: revoked },
    origin: {},
  });

  return revoked;
}

