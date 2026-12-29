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
 * How far back the removal allowance is counted.
 *
 * Without a limit of some kind the device limit means nothing: a shared
 * password would just rotate through the sign-out button all day. Seven days
 * makes sharing impractical.
 */
export const DEVICE_REMOVAL_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * How many devices a student may sign out inside that window.
 *
 * It was one, and one is too few for people who are not sharing anything. A
 * cleared cookie is a new device. So is a private window, a new browser
 * profile, a phone that wiped its site data to save space, and the work
 * laptop that resets every login. None of those is a second person, and all
 * of them cost a slot — so a student with a laptop and a phone could be
 * locked out of the course he paid for for a week by doing nothing wrong.
 *
 * Three in seven days leaves that student unblocked while keeping the thing
 * the limit is actually for: a password passed around a group still runs out,
 * and runs out quickly, because a group gets through slots far faster than
 * one person does.
 *
 * The limit on how many devices may watch at once is untouched: still two.
 * This is the allowance for *changing* which two.
 */
export const DEVICE_REMOVALS_PER_WINDOW = 3;

/**
 * How long a session may sit untouched before signing it out is the obvious
 * move.
 *
 * A day. The case this is for is the commonest one by far — the same person,
 * on the same browser, whose cookie went — and the tell is a session with
 * this device's own label that nothing has used since yesterday. Shorter than
 * a day would start pointing at the laptop someone is still using at the
 * other end of the house.
 */
export const DEVICE_STALE_MS = 24 * 60 * 60 * 1000;

/** What the device list shows about one signed-in device. */
export type DeviceSummary = {
  /** The session's id — what resolve and delete act on. */
  id: string;
  label: string;
  lastSeenAt: Date;
  /**
   * This is almost certainly the browser you are on, left behind.
   *
   * Same label, and nothing has used it for a day. The page puts it first
   * and says why, because the student is about to choose which of two
   * devices to sign out and one of them is probably himself.
   */
  suggested: boolean;
};

export function toDeviceSummary(session: Session, suggested = false): DeviceSummary {
  return {
    id: session.id,
    label: session.deviceLabel,
    lastSeenAt: session.lastSeenAt,
    suggested,
  };
}

/**
 * The devices to offer, the likeliest one first.
 *
 * A cleared cookie is the commonest way to meet this screen, and when that is
 * what happened one of the two devices in the way is the very browser the
 * person is sitting at — same label, and untouched since before the cookie
 * went. Offering that one first turns the screen from "pick one of your two
 * devices to lose" into "this one looks like this browser; sign it out".
 *
 * Only ever reordering: both devices are still offered, and a student who
 * knows better can pick the other. Nothing is signed out without a choice.
 */
export function offerOrder(
  sessions: readonly Session[],
  thisDeviceLabel: string,
  now: number = Date.now(),
): DeviceSummary[] {
  const stale = (session: Session): boolean =>
    session.deviceLabel === thisDeviceLabel &&
    now - session.lastSeenAt.getTime() >= DEVICE_STALE_MS;

  const suggested = sessions.filter(stale);
  const rest = sessions.filter((session) => !stale(session));

  /*
   * Only one is marked, even when two match.
   *
   * Two stale sessions with this label is a browser that lost its cookie
   * twice, and "both of these are probably you" is not advice — it is the
   * same question again. The older one is the safer of the two to suggest:
   * of the pair, it is the one that has been dead longest.
   */
  const ordered = [...suggested].sort(
    (a, b) => a.lastSeenAt.getTime() - b.lastSeenAt.getTime(),
  );

  return [
    ...ordered.map((session, index) => toDeviceSummary(session, index === 0)),
    ...rest.map((session) => toDeviceSummary(session)),
  ];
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

/**
 * When the allowance opens again, or null if it is not spent.
 *
 * Given the times of this account's removals, newest first or in any order.
 * Nothing is owed until three of them fall inside the window; once they do,
 * the wait ends when the oldest of those three leaves it — which is the
 * moment there is room for a fourth.
 *
 * A time already past is reported as null rather than as a date in the past:
 * every caller is asking "is he waiting, and until when", and "until last
 * Tuesday" is not an answer to that.
 */
export function cooldownEndsAt(removals: readonly Date[], now: number = Date.now()): Date | null {
  const inWindow = removals
    .filter((at) => now - at.getTime() < DEVICE_REMOVAL_WINDOW_MS)
    .sort((a, b) => a.getTime() - b.getTime());

  if (inWindow.length < DEVICE_REMOVALS_PER_WINDOW) return null;

  // The oldest that still counts. With more than the allowance in the window
  // — possible only if the allowance was lowered — it is the one whose
  // leaving first makes room.
  const freesUp = inWindow[inWindow.length - DEVICE_REMOVALS_PER_WINDOW];
  if (!freesUp) return null;

  const ends = new Date(freesUp.getTime() + DEVICE_REMOVAL_WINDOW_MS);
  return ends.getTime() > now ? ends : null;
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
 * This account's removal times inside the window, for the allowance count.
 *
 * Takes any Prisma client, because the only reading of it that means anything
 * is the one inside `removeDevice`'s transaction, after the user row is
 * locked. Asked outside a lock it is a guess that two requests can both pass.
 */
export async function removalsInWindow(
  client: Pick<typeof prisma, "deviceRemoval">,
  userId: string,
  now: Date = new Date(),
): Promise<Date[]> {
  const rows = await client.deviceRemoval.findMany({
    where: { userId, createdAt: { gt: new Date(now.getTime() - DEVICE_REMOVAL_WINDOW_MS) } },
    select: { createdAt: true },
    orderBy: { createdAt: "asc" },
  });
  return rows.map((row) => row.createdAt);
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
