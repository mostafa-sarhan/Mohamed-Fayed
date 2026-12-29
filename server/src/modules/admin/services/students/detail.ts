/**
 * One student: everything their page shows.
 */
import {
  DeviceAttemptOutcome,
  EnrollmentSource,
  PaymentProvider,
  SessionKind,
} from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { currentOffer } from "../../../offer/services/offer.service.js";
import { type KeyRush, keyRushFor } from "../../../../lib/video/key-requests.js";
import {
  cooldownEndsAt,
  DEVICE_LIMIT,
  DEVICE_REMOVALS_PER_WINDOW,
  removalsInWindow,
} from "../../../../lib/auth/devices.js";
import {
  accessOf,
  ACTIVITY_DAYS,
  DEVICE_WINDOW,
  findStudent,
  since,
  type StudentAccess,
} from "./rules.js";
import { flaggedAmong, lastActive, lastSeenFor } from "./filters.js";
import { displayName } from "../../../../lib/display-name.js";
import { sqlTime } from "../../../../lib/time/sql.js";

/** The most device-activity rows one student's page shows. */
const ACTIVITY_ROWS = 20;

/**
 * How far apart a device swap's two records may sit and still be one event.
 *
 * The `RESOLVED` attempt and the session it created are written in the same
 * request, so the gap is milliseconds. Ten seconds is generous enough to
 * survive a slow write and far too short to join two real sign-ins.
 */
const SWAP_DRIFT_MS = 10_000;

/* -- one student ----------------------------------------------------------- */

export type StudentDetail = {
  id: string;
  name: string;
  email: string;
  emailConfirmed: boolean;
  access: StudentAccess;
  flagged: boolean;
  joinedAt: Date;
  lastActiveAt: Date | null;
  suspendedAt: Date | null;
  suspendReason: string | null;
  /**
   * The enrolment, live or revoked.
   *
   * Revoking is not a refund and not an erasure: what the student paid, when
   * they were given access and when it was taken away are all still true
   * afterwards, and the page says so. `access` above is what they can do
   * today; this is the history behind it.
   */
  enrolment: {
    courseTitle: string;
    source: EnrollmentSource;
    grantedAt: Date;
    note: string | null;
    revokedAt: Date | null;
    revokeReason: string | null;
  } | null;
  payment: {
    amountCents: number;
    currency: string;
    provider: PaymentProvider;
    paidAt: Date | null;
    reference: string | null;
  } | null;
  devices: {
    id: string;
    label: string;
    lastSeenAt: Date;
    createdAt: Date;
  }[];
  deviceLimit: number;
  /** When the removal allowance opens again, or null if it is not spent. */
  cooldownUntil: Date | null;
  /** How many of the window's removals this account has spent, and of how
      many. The owner's page shows "2 of 3 this week" rather than a bare
      "waiting": the first says how close somebody is, the second only that
      he is not there yet. */
  removalsUsed: number;
  removalsAllowed: number;
  /**
   * This account asked for most of the course's film keys in a few minutes.
   *
   * Null almost always, and a note when it is not. The page says what was
   * counted and leaves the judgement to the owner — it does not accuse
   * anybody, and nothing anywhere acts on it: the student keeps watching,
   * keeps his session, and is never told. The honest causes are real (a
   * flaky connection, a reopened tab, skimming for a place) and being wrong
   * about somebody who paid costs more than a line the owner can ignore.
   */
  keyRush: KeyRush | null;
  activity: {
    id: string;
    label: string;
    at: Date;
    outcome: "SIGNED_IN" | "REFUSED" | "RESOLVED" | "COOLDOWN";
  }[];
  stats: {
    distinctDevices: number;
    refusedAttempts: number;
    days: number;
  };
  /**
   * What the course costs, so the grant dialog can start from it.
   *
   * Null when no course exists yet. It is the asking price, not what this
   * student paid — a transfer can be short, or a discount agreed by phone —
   * so the owner can type over it.
   */
  /** The course, with what a student pays today — not necessarily its full price. */
  course: { title: string; priceCents: number; currency: string } | null;
};

export async function getStudent(id: string): Promise<StudentDetail> {
  const student = await findStudent(id);
  const from = since(ACTIVITY_DAYS);

  const [enrolment, devices, attempts, recentSessions, flagged, course] = await Promise.all([
    // Not `revokedAt: null`: a revoked enrolment is the only record of what
    // this student paid, and hiding it makes a refunded student look like
    // one who never bought anything.
    prisma.enrollment.findFirst({
      where: { userId: id },
      orderBy: { grantedAt: "desc" },
      select: {
        grantedAt: true,
        revokedAt: true,
        revokeReason: true,
        source: true,
        note: true,
        course: { select: { title: true } },
        payment: {
          select: {
            amountCents: true,
            currency: true,
            provider: true,
            paidAt: true,
            note: true,
          },
        },
      },
    }),

    prisma.session.findMany({
      where: {
        userId: id,
        kind: SessionKind.STUDENT,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastSeenAt: "desc" },
      select: { id: true, deviceLabel: true, lastSeenAt: true, createdAt: true },
    }),

    prisma.deviceAttempt.findMany({
      where: { userId: id, createdAt: { gte: from } },
      orderBy: { createdAt: "desc" },
      take: ACTIVITY_ROWS,
      select: { id: true, deviceId: true, deviceLabel: true, outcome: true, createdAt: true },
    }),

    // Sessions that were *made* in the window are the "signed in" lines of
    // the activity list; the attempts table only holds the ones that failed
    // or that swapped a device out.
    prisma.session.findMany({
      where: { userId: id, kind: SessionKind.STUDENT, createdAt: { gte: from } },
      orderBy: { createdAt: "desc" },
      take: ACTIVITY_ROWS,
      select: { id: true, deviceId: true, deviceLabel: true, createdAt: true },
    }),

    flaggedAmong([id]),

    /*
     * The one course, for the grant dialog's starting amount.
     *
     * `currentOffer()` rather than the course's own `priceCents`, which is
     * the full price: while a launch offer is running, what a student
     * actually pays is the offer price, and suggesting 6,000 for somebody
     * who transferred 4,000 is a figure the owner has to correct every
     * single time.
     *
     * Read outside a transaction because nothing here depends on it being
     * the same row the grant later locks: it is a suggestion in a field, not
     * a decision.
     */
    courseForGrant(),
  ]);

  /*
   * A swap is one event written in two places.
   *
   * When a student at the device limit signs in on a third device, the old
   * one is removed and a `RESOLVED` attempt is recorded — and the sign-in
   * that followed is a session. Listing both says the account was used twice
   * in the same second on the same device, which is not what happened. The
   * attempt is the one kept, because "Swapped in" is the more useful of the
   * two things to be told.
   */
  const swaps = attempts
    .filter((row) => row.outcome === DeviceAttemptOutcome.RESOLVED)
    .map((row) => ({ deviceId: row.deviceId, at: row.createdAt.getTime() }));

  /*
   * The attempt and the session it caused are written in one request but not
   * in one statement, so their timestamps differ by milliseconds rather than
   * matching exactly. A few seconds of slack pairs them; it is far too narrow
   * to swallow a genuine second sign-in on the same device.
   */
  const cameFromSwap = (deviceId: string, at: Date): boolean =>
    swaps.some(
      (swap) => swap.deviceId === deviceId && Math.abs(swap.at - at.getTime()) <= SWAP_DRIFT_MS,
    );

  const activity = [
    ...attempts.map((row) => ({
      id: row.id,
      label: row.deviceLabel,
      at: row.createdAt,
      outcome: row.outcome,
    })),
    ...recentSessions
      .filter((row) => !cameFromSwap(row.deviceId, row.createdAt))
      .map((row) => ({
        id: row.id,
        label: row.deviceLabel,
        at: row.createdAt,
        outcome: "SIGNED_IN" as const,
      })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, ACTIVITY_ROWS);

  const [stats, lastSeen, removals, keyRush] = await Promise.all([
    deviceStats(id),
    lastSeenFor([id]),
    // The allowance is three removals in seven days, counted from rows: the
    // student's old `lastDeviceRemovalAt` says when the last one was, not how
    // many there have been, so it cannot answer "is he waiting".
    removalsInWindow(prisma, id),
    // A quiet note, and only that: nothing on this page or behind it refuses
    // anybody because of it. See lib/video/key-requests.ts.
    keyRushFor(prisma, id),
  ]);
  const payment = enrolment?.payment ?? null;

  return {
    id: student.id,
    name: displayName(student),
    email: student.email,
    emailConfirmed: student.emailVerifiedAt !== null,
    // A revoked enrolment is history, not access: the grant date is handed
    // over only while it still stands, so "unpaid" stays right.
    access: accessOf({
      status: student.status,
      enrolledAt: enrolment?.revokedAt === null ? enrolment.grantedAt : null,
    }),
    flagged: flagged.has(student.id),
    joinedAt: student.createdAt,
    lastActiveAt: lastActive(lastSeen.get(student.id), student.lastLoginAt),
    suspendedAt: student.suspendedAt,
    suspendReason: student.suspendReason,
    enrolment: enrolment
      ? {
          courseTitle: enrolment.course.title,
          source: enrolment.source,
          grantedAt: enrolment.grantedAt,
          note: enrolment.note,
          revokedAt: enrolment.revokedAt,
          revokeReason: enrolment.revokeReason,
        }
      : null,
    payment: payment
      ? {
          amountCents: payment.amountCents,
          currency: payment.currency,
          provider: payment.provider,
          paidAt: payment.paidAt,
          reference: payment.note,
        }
      : null,
    devices: devices.map((row) => ({
      id: row.id,
      label: row.deviceLabel,
      lastSeenAt: row.lastSeenAt,
      createdAt: row.createdAt,
    })),
    deviceLimit: DEVICE_LIMIT,
    cooldownUntil: cooldownEndsAt(removals),
    removalsUsed: removals.length,
    removalsAllowed: DEVICE_REMOVALS_PER_WINDOW,
    keyRush,
    activity,
    stats: { ...stats, days: ACTIVITY_DAYS },
    course,
  };
}

/** How many devices and refusals in the window, for the warning line. */
async function deviceStats(id: string): Promise<{ distinctDevices: number; refusedAttempts: number }> {
  const from = since(ACTIVITY_DAYS);

  const [rows, refused] = await Promise.all([
    prisma.$queryRaw<{ devices: number }[]>`
      SELECT COUNT(DISTINCT seen."deviceId")::int AS "devices"
      FROM (
        SELECT "deviceId" FROM "Session"
        WHERE "userId" = ${id} AND ${DEVICE_WINDOW.sessionColumn} >= ${sqlTime(from)}
        UNION ALL
        SELECT "deviceId" FROM "DeviceAttempt"
        WHERE "userId" = ${id} AND ${DEVICE_WINDOW.attemptColumn} >= ${sqlTime(from)}
      ) AS seen
    `,
    prisma.deviceAttempt.count({
      where: { userId: id, createdAt: { gte: from }, outcome: "REFUSED" },
    }),
  ]);

  return { distinctDevices: rows[0]?.devices ?? 0, refusedAttempts: refused };
}

/**
 * The course and what it costs right now, for the grant dialog.
 *
 * Null when there is no course yet, which is the state the dashboard starts
 * in; the dialog leaves its amount field empty for that.
 */
async function courseForGrant(): Promise<{
  title: string;
  priceCents: number;
  currency: string;
} | null> {
  const course = await prisma.course.findFirst({
    orderBy: { createdAt: "asc" },
    select: { title: true },
  });
  if (course === null) return null;

  const offer = await currentOffer();
  return { title: course.title, priceCents: offer.priceCents, currency: offer.currency };
}
