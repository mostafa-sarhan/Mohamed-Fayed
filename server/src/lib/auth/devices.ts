import { type DeviceAttemptOutcome, type Prisma, type Session, SessionKind } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import type { RequestOrigin } from "../audit.js";
import type { Device } from "./device.js";
import { AppError } from "../../utils/app-error.js";

/**
 * How many devices one student may be signed in on.
 *
 * The course is sold to a person, not to a household, and an unlimited
 * account is a password worth sharing. Two is the number that lets someone
 * use a laptop and a phone without thinking about it, and makes passing the
 * account around annoying enough not to bother.
 */
export const DEVICE_LIMIT = 2;

/**
 * How long before a student may swap devices again.
 *
 * Without it the limit means nothing: a shared password would just rotate
 * through the sign-out button all day. Seven days makes sharing impractical
 * while still letting someone who really did get a new phone move across.
 */
export const DEVICE_REMOVAL_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

/** What the device list shows about one signed-in device. */
export type DeviceSummary = {
  /** The session's id — what resolve and delete act on. */
  id: string;
  label: string;
  lastSeenAt: Date;
};

export function toDeviceSummary(session: Session): DeviceSummary {
  return { id: session.id, label: session.deviceLabel, lastSeenAt: session.lastSeenAt };
}

/**
 * The filter for "signed in right now": not revoked, not expired.
 *
 * Student sessions only. The owner's dashboard sessions live in the same
 * table, and if they were counted here the owner would burn device slots on
 * their own site by doing admin work — and would see dashboard sessions in a
 * device list that is about watching lessons.
 */
export function activeSessions(userId: string): Prisma.SessionWhereInput {
  return { userId, kind: SessionKind.STUDENT, revokedAt: null, expiresAt: { gt: new Date() } };
}

/** The same question asked of the dashboard's sessions. */
export function activeAdminSessions(userId: string): Prisma.SessionWhereInput {
  return { userId, kind: SessionKind.ADMIN, revokedAt: null, expiresAt: { gt: new Date() } };
}

/**
 * The limit has been reached and this device cannot have a session.
 *
 * Carries the devices that are using the slots, because the whole point of
 * this refusal is to let the person choose one to sign out — a 409 with no
 * list would be a dead end.
 */
export class DeviceLimitError extends AppError {
  readonly userId: string;
  readonly devices: DeviceSummary[];

  constructor(userId: string, devices: DeviceSummary[]) {
    super(409, "DEVICE_LIMIT", "This account is already signed in on two devices.", { devices });
    this.name = "DeviceLimitError";
    this.userId = userId;
    this.devices = devices;
  }
}

/** When the cooldown lifts, or null if there is none to serve. */
export function cooldownEndsAt(lastRemovalAt: Date | null): Date | null {
  if (!lastRemovalAt) return null;
  const ends = new Date(lastRemovalAt.getTime() + DEVICE_REMOVAL_COOLDOWN_MS);
  return ends.getTime() > Date.now() ? ends : null;
}

export function deviceCooldownError(retryAt: Date): AppError {
  return new AppError(
    429,
    "DEVICE_COOLDOWN",
    "You have changed devices recently. Please try again later.",
    { retryAt: retryAt.toISOString() },
  );
}

/**
 * Records a sign-in the device limit got in the way of.
 *
 * Deliberately outside whatever transaction produced it: a refusal rolls its
 * transaction back, and the row saying it happened must survive that. Written
 * on a best-effort basis for the same reason the audit log is — losing a log
 * line is not a reason to fail a request that was otherwise answered
 * correctly.
 */
export async function recordDeviceAttempt(entry: {
  userId: string;
  device: Device;
  origin: RequestOrigin;
  outcome: DeviceAttemptOutcome;
}): Promise<void> {
  try {
    await prisma.deviceAttempt.create({
      data: {
        userId: entry.userId,
        deviceId: entry.device.id,
        deviceLabel: entry.device.label,
        outcome: entry.outcome,
        ...(entry.origin.ip === undefined ? {} : { ip: entry.origin.ip }),
        ...(entry.origin.userAgent === undefined ? {} : { userAgent: entry.origin.userAgent }),
      },
    });
  } catch (error) {
    console.error("Failed to record a device attempt:", error);
  }
}
