import {
  DeviceAttemptOutcome,
  EnrollmentSource,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  Role,
  SessionKind,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { writeAuditLog, type RequestOrigin } from "../../lib/audit.js";
import { cooldownEndsAt, DEVICE_LIMIT } from "../../lib/devices.js";
import { AppError } from "../../utils/app-error.js";
import { resetDevices } from "../auth/devices.service.js";
import {
  compareForm,
  PAGE_SIZE,
  type GrantAccessInput,
  type StudentExportQuery,
  type StudentFilter,
  type StudentListQuery,
} from "./students.schema.js";

/**
 * The owner's view of one student and of all of them.
 *
 * Two ideas run through this file and are worth stating once.
 *
 * **Access has one definition.** `accessOf` below is it, and the filters, the
 * counts, the list, the detail and the CSV all go through it. The temptation
 * in a file like this is to write the rule once in SQL for the filters and
 * again in TypeScript for the rows; they then disagree the first time anyone
 * changes one, and the count at the top of the page stops matching the rows
 * underneath it.
 *
 * **The list never asks a question per row.** Twenty-five students must cost
 * the same number of queries as one. Everything a row needs that is not on
 * the user row — the enrolment, the payment, the device count — is fetched
 * for the whole page at once and joined in memory.
 */

/* -- the rules ------------------------------------------------------------- */

/**
 * How many different devices in thirty days make an account look shared.
 *
 * Four, which is `DEVICE_LIMIT` twice over: two devices is the allowance, so
 * four distinct devices means the allowance was filled and then emptied and
 * filled again. Refused attempts count — an account being passed around shows
 * up as refusals precisely because the limit stopped them becoming sessions.
 *
 * Derived from `DEVICE_LIMIT` rather than written as `4`, so that raising the
 * allowance cannot silently leave this behind.
 */
export const FLAGGED_MIN_DEVICES = DEVICE_LIMIT * 2;

/** The window the flag and the activity list both look back over. */
export const ACTIVITY_DAYS = 30;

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

/** Rows per batch while writing a CSV, so a big export is never all in memory. */
const EXPORT_BATCH = 500;

/** The most rows one CSV holds. Past this the answer is a real report, not a file. */
const EXPORT_LIMIT = 50_000;

export type StudentAccess = "enrolled" | "unpaid" | "suspended";

/**
 * The one definition of access, in its one order.
 *
 * Suspended wins over everything: a suspended student cannot watch the course
 * whatever they paid, so showing them as "Enrolled" would be telling the
 * owner something that is not true. Below that, an enrolment that has not
 * been revoked is access, and anything else is unpaid.
 */
function accessOf(row: { status: UserStatus; enrolledAt: Date | null }): StudentAccess {
  if (row.status === UserStatus.SUSPENDED) return "suspended";
  return row.enrolledAt === null ? "unpaid" : "enrolled";
}

function since(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/**
 * "Was this device used in the window?", in the one form every query asks it.
 *
 * A session's `createdAt` is when it was *made*; `lastSeenAt` is when it was
 * last used. Those are the same thing for a browser signed in this week and
 * nothing like it for the phone someone signed in on last year and opens
 * every morning — which is exactly the account the flag exists to notice.
 * A `DeviceAttempt` is a moment rather than a thing that lasts, so its
 * `createdAt` is its "when".
 *
 * Both halves are written once here and read by the flagged queries, the
 * detail's stats and the CSV, because three copies of a definition is three
 * chances for the number on the page to disagree with the number in the file.
 */
const DEVICE_WINDOW = {
  sessionColumn: Prisma.sql`"lastSeenAt"`,
  attemptColumn: Prisma.sql`"createdAt"`,
};

/* -- finding them ---------------------------------------------------------- */

/**
 * Makes a search term mean itself.
 *
 * Postgres `LIKE` reads `%` and `_` as wildcards, so a search for "100%"
 * would otherwise match everybody. Prisma's `contains` compiles to `LIKE`
 * and offers no way to turn that off, so the characters are escaped here
 * with Postgres's default escape character, the backslash. Only Prisma's
 * query uses this: the raw queries in this file search nothing.
 *
 * The backslash goes first: escaping it after the others would escape the
 * escapes.
 */
function escapeLike(term: string): string {
  return term.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

/**
 * Everyone this module can see.
 *
 * `STUDENT` only, and it is the first clause of every query here. The owner's
 * own row is not a student, so asking for it by id finds nothing and gets the
 * same 404 as an id that was never real — which is the answer we want, since
 * these routes can suspend people.
 */
const STUDENTS: Prisma.UserWhereInput = { role: Role.STUDENT };

function searchWhere(q: string | undefined): Prisma.UserWhereInput {
  if (!q) return {};

  const term = escapeLike(q);
  // `insensitive` is ICU case folding in Postgres, which handles Arabic,
  // Turkish dotless i and the rest; `toLowerCase()` here would not.
  return {
    OR: [
      { name: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
    ],
  };
}

/**
 * The ids flagged for device sharing, within a set of candidates.
 *
 * One query over both tables for the whole page, rather than one per student.
 * `Session` and `DeviceAttempt` are unioned because a refused attempt never
 * became a session: neither table alone is the answer.
 *
 * When `ids` is empty the query is skipped — `IN ()` is not valid SQL, and
 * there is nothing to ask about anyway.
 */
async function flaggedAmong(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();

  const from = since(ACTIVITY_DAYS);
  const rows = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT seen."userId"
    FROM (
      SELECT "userId", "deviceId" FROM "Session"
      WHERE ${DEVICE_WINDOW.sessionColumn} >= ${from} AND "userId" IN (${Prisma.join(ids)})
      UNION ALL
      SELECT "userId", "deviceId" FROM "DeviceAttempt"
      WHERE ${DEVICE_WINDOW.attemptColumn} >= ${from} AND "userId" IN (${Prisma.join(ids)})
    ) AS seen
    GROUP BY seen."userId"
    HAVING COUNT(DISTINCT seen."deviceId") >= ${FLAGGED_MIN_DEVICES}
  `;

  return new Set(rows.map((row) => row.userId));
}

/** Every flagged student id, for the counts and the "flagged" filter. */
async function allFlaggedIds(): Promise<string[]> {
  const from = since(ACTIVITY_DAYS);
  const rows = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT seen."userId"
    FROM (
      SELECT s."userId", s."deviceId" FROM "Session" s
      JOIN "User" u ON u."id" = s."userId" AND u."role" = ${Role.STUDENT}::"Role"
      WHERE s."lastSeenAt" >= ${from}
      UNION ALL
      SELECT a."userId", a."deviceId" FROM "DeviceAttempt" a
      JOIN "User" u ON u."id" = a."userId" AND u."role" = ${Role.STUDENT}::"Role"
      WHERE a."createdAt" >= ${from}
    ) AS seen
    GROUP BY seen."userId"
    HAVING COUNT(DISTINCT seen."deviceId") >= ${FLAGGED_MIN_DEVICES}
  `;

  return rows.map((row) => row.userId);
}

/**
 * When each of these students was last here, in one query for the whole page.
 *
 * `User.lastLoginAt` only moves at sign-in, and a student who signed in once
 * in November and has watched the course every day since would read as "last
 * active 28 Nov" — the one number the owner uses to decide who is actually
 * using what they paid for. The newest `lastSeenAt` across their sessions is
 * the real answer.
 *
 * Revoked and expired sessions count: they are not a way in any more, but
 * they are still a record of when somebody was here, and leaving them out
 * would make resetting a student's devices look like the student going quiet.
 *
 * Students with no session at all are simply absent from the result, and the
 * caller falls back to `lastLoginAt`.
 */
async function lastSeenFor(ids: string[]): Promise<Map<string, Date>> {
  if (ids.length === 0) return new Map();

  const rows = await prisma.session.groupBy({
    by: ["userId"],
    where: { userId: { in: ids }, kind: SessionKind.STUDENT },
    _max: { lastSeenAt: true },
  });

  const seen = new Map<string, Date>();
  for (const row of rows) {
    if (row._max.lastSeenAt) seen.set(row.userId, row._max.lastSeenAt);
  }
  return seen;
}

/** The later of the two, or whichever one exists. */
function lastActive(seen: Date | undefined, lastLoginAt: Date | null): Date | null {
  if (!seen) return lastLoginAt;
  if (!lastLoginAt) return seen;
  return seen > lastLoginAt ? seen : lastLoginAt;
}

/**
 * The `where` for one view.
 *
 * Access is expressed as a condition on the enrolment relation rather than as
 * a column, because there is no column: "enrolled" is "has an enrolment that
 * is not revoked", and the database is the only thing that knows.
 */
function filterWhere(filter: StudentFilter, flaggedIds: string[] | null): Prisma.UserWhereInput {
  const liveEnrolment: Prisma.UserWhereInput = {
    enrollments: { some: { revokedAt: null } },
  };

  switch (filter) {
    case "enrolled":
      return { status: UserStatus.ACTIVE, ...liveEnrolment };

    case "unpaid":
      return { status: UserStatus.ACTIVE, NOT: liveEnrolment };

    case "suspended":
      return { status: UserStatus.SUSPENDED };

    case "flagged":
      // `?? []` cannot happen in practice — the caller always resolves the
      // ids for this filter — but an empty list is the right answer if it
      // ever did, rather than every student.
      return { id: { in: flaggedIds ?? [] } };

    case "all":
      return {};
  }
}

export type StudentRow = {
  id: string;
  name: string;
  email: string;
  access: StudentAccess;
  flagged: boolean;
  activeDevices: number;
  deviceLimit: number;
  joinedAt: Date;
  lastActiveAt: Date | null;
};

export type StudentListResult = {
  students: StudentRow[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<StudentFilter, number>;
};

/**
 * One page of students, with the count behind every tab.
 *
 * The query count is fixed: it does not grow with the number of rows. One
 * `findMany` for the page, one `count` for the view, four counts for the
 * other tabs, one union for the flags, one `groupBy` for the live devices.
 */
export async function listStudents(query: StudentListQuery): Promise<StudentListResult> {
  const { filter, q, page } = query;

  // Needed before the page query when the view *is* flagged, and for the tab
  // counts either way, so it is always resolved first.
  const flaggedIds = await allFlaggedIds();

  const where: Prisma.UserWhereInput = {
    ...STUDENTS,
    ...searchWhere(q),
    ...filterWhere(filter, flaggedIds),
  };

  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      // Newest first, and `id` behind it so the order is total. Two students
      // who joined in the same millisecond would otherwise be free to swap
      // places between page 1 and page 2, which is how a row goes missing
      // from a paginated list.
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        createdAt: true,
        lastLoginAt: true,
        enrollments: {
          where: { revokedAt: null },
          select: { createdAt: true },
          take: 1,
        },
      },
    }),
  ]);

  const ids = rows.map((row) => row.id);

  const [liveDevices, lastSeen, counts] = await Promise.all([
    // One grouped count for the whole page.
    prisma.session.groupBy({
      by: ["userId"],
      where: {
        userId: { in: ids },
        kind: SessionKind.STUDENT,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      _count: { _all: true },
    }),
    lastSeenFor(ids),
    countEveryFilter(q, flaggedIds),
  ]);

  const devicesBy = new Map(liveDevices.map((row) => [row.userId, row._count._all]));
  const flagged = new Set(flaggedIds);

  return {
    students: rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      access: accessOf({ status: row.status, enrolledAt: row.enrollments[0]?.createdAt ?? null }),
      flagged: flagged.has(row.id),
      activeDevices: devicesBy.get(row.id) ?? 0,
      deviceLimit: DEVICE_LIMIT,
      joinedAt: row.createdAt,
      lastActiveAt: lastActive(lastSeen.get(row.id), row.lastLoginAt),
    })),
    total,
    page,
    pageSize: PAGE_SIZE,
    counts,
  };
}

/** The number behind each tab, under the search that is in force. */
async function countEveryFilter(
  q: string | undefined,
  flaggedIds: string[],
): Promise<Record<StudentFilter, number>> {
  const base: Prisma.UserWhereInput = { ...STUDENTS, ...searchWhere(q) };

  const [all, enrolled, unpaid, suspended, flagged] = await Promise.all([
    prisma.user.count({ where: base }),
    prisma.user.count({ where: { ...base, ...filterWhere("enrolled", flaggedIds) } }),
    prisma.user.count({ where: { ...base, ...filterWhere("unpaid", flaggedIds) } }),
    prisma.user.count({ where: { ...base, ...filterWhere("suspended", flaggedIds) } }),
    prisma.user.count({ where: { ...base, ...filterWhere("flagged", flaggedIds) } }),
  ]);

  return { all, enrolled, unpaid, suspended, flagged };
}

/* -- one student ----------------------------------------------------------- */

/**
 * The same answer for the owner's own id, another admin's, and an id that was
 * never real.
 *
 * These routes suspend people and revoke their access. If "that is the owner"
 * and "that does not exist" were different answers, this would be a way to
 * discover admin ids.
 */
function studentNotFound(): AppError {
  return new AppError(404, "STUDENT_NOT_FOUND", "No such student.");
}

async function findStudent(id: string) {
  const student = await prisma.user.findFirst({
    where: { id, ...STUDENTS },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      emailVerifiedAt: true,
      suspendedAt: true,
      suspendReason: true,
      lastLoginAt: true,
      lastDeviceRemovalAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!student) throw studentNotFound();
  return student;
}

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
  cooldownUntil: Date | null;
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

    // The one course, for the grant dialog's starting amount. Read outside a
    // transaction because nothing here depends on it being the same row the
    // grant later locks: it is a suggestion in a field, not a decision.
    prisma.course.findFirst({
      orderBy: { createdAt: "asc" },
      select: { title: true, priceCents: true, currency: true },
    }),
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

  const [stats, lastSeen] = await Promise.all([deviceStats(id), lastSeenFor([id])]);
  const payment = enrolment?.payment ?? null;

  return {
    id: student.id,
    name: student.name,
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
    cooldownUntil: cooldownEndsAt(student.lastDeviceRemovalAt),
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
        WHERE "userId" = ${id} AND ${DEVICE_WINDOW.sessionColumn} >= ${from}
        UNION ALL
        SELECT "deviceId" FROM "DeviceAttempt"
        WHERE "userId" = ${id} AND ${DEVICE_WINDOW.attemptColumn} >= ${from}
      ) AS seen
    `,
    prisma.deviceAttempt.count({
      where: { userId: id, createdAt: { gte: from }, outcome: "REFUSED" },
    }),
  ]);

  return { distinctDevices: rows[0]?.devices ?? 0, refusedAttempts: refused };
}

/* -- granting access ------------------------------------------------------- */

/**
 * Who did it and from where, for the audit trail.
 *
 * Taken from the guard and the request, never from the body: a client that
 * could name the actor could blame someone else.
 */
export type StudentActionContext = {
  actorId: string;
  origin: RequestOrigin;
};

/**
 * One InstaPay reference, in the one form it is compared in.
 *
 * `compareForm` is the fold: digits to 0-9, letters upper-cased, everything
 * else dropped. So "ab 12 cd", "AB-12-CD", "AB/12/CD" and the same reference
 * typed on an Arabic keyboard are one transfer. The owner's own text is kept
 * separately, in the payment's note, because that is what they will hold
 * against their bank statement.
 *
 * The `instapay:` prefix is what keeps this out of the way of the card
 * provider. `Payment.providerRef` is unique across every provider — that is
 * what stops a replayed webhook creating a second payment — so an InstaPay
 * reference and an XPay transaction id live in the same column. Namespacing
 * means a card transaction whose id happens to read "AB12CD" cannot collide
 * with a transfer of the same name, and cannot be used to block one.
 */
function normaliseReference(reference: string): string {
  return `instapay:${compareForm(reference)}`;
}

/** The course access is granted to. There is one; this is where that is assumed. */
async function theCourse(tx: Prisma.TransactionClient) {
  const course = await tx.course.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true, priceCents: true, currency: true },
  });

  if (!course) {
    throw new AppError(409, "NO_COURSE", "There is no course to give access to yet.");
  }

  return course;
}

/**
 * Takes the student's row for the rest of the transaction.
 *
 * `FOR UPDATE` is the whole defence against a double-click. Two requests
 * arriving together both read "not enrolled" and both insert, unless one of
 * them is made to wait — and the unique index on `(userId, courseId)` would
 * then turn the loser into a 500 rather than the 409 it deserves. Locking the
 * row first makes the second request read the first one's work and refuse it
 * properly.
 *
 * Returns nothing: it is the lock that matters, and the caller re-reads what
 * it needs inside the same transaction.
 */
async function lockStudent(tx: Prisma.TransactionClient, id: string): Promise<void> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "User"
    WHERE "id" = ${id} AND "role" = ${Role.STUDENT}::"Role"
    FOR UPDATE
  `;

  if (locked.length === 0) throw studentNotFound();
}

export type GrantResult = { access: StudentAccess };

export async function grantAccess(
  id: string,
  input: GrantAccessInput,
  context: StudentActionContext,
): Promise<GrantResult> {
  const granted = await prisma.$transaction(async (tx) => {
    await lockStudent(tx, id);

    const student = await tx.user.findUniqueOrThrow({
      where: { id },
      select: { status: true },
    });

    // A suspended student has no access by definition, so granting it would
    // produce a row that says "enrolled" about someone who cannot sign in.
    // Lifting the suspension first is the honest order.
    if (student.status === UserStatus.SUSPENDED) {
      throw new AppError(
        409,
        "STUDENT_SUSPENDED",
        "Lift the suspension before giving access.",
      );
    }

    const course = await theCourse(tx);

    const existing = await tx.enrollment.findUnique({
      where: { userId_courseId: { userId: id, courseId: course.id } },
      select: { id: true, revokedAt: true, paymentId: true },
    });

    if (existing && existing.revokedAt === null) {
      throw new AppError(409, "ALREADY_ENROLLED", "This student already has access.");
    }

    let paymentId: string | null = null;

    if (input.method === "INSTAPAY") {
      const providerRef = normaliseReference(input.reference);

      const clash = await tx.payment.findUnique({
        where: { providerRef },
        select: { id: true },
      });

      // Checked rather than caught, so the message can name the problem. The
      // unique index behind it is still the thing that guarantees it: two
      // requests racing past this check meet the index instead, and the
      // catch below turns that into the same answer.
      if (clash) {
        throw new AppError(
          409,
          "REFERENCE_USED",
          "That InstaPay reference has already been recorded.",
        );
      }

      const payment = await tx.payment
        .create({
          data: {
            userId: id,
            courseId: course.id,
            provider: PaymentProvider.INSTAPAY,
            providerRef,
            amountCents: input.amountCents,
            currency: course.currency,
            status: PaymentStatus.PAID,
            paidAt: new Date(),
            note: input.reference,
            recordedById: context.actorId,
          },
          select: { id: true },
        })
        .catch((error: unknown) => {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
          ) {
            throw new AppError(
              409,
              "REFERENCE_USED",
              "That InstaPay reference has already been recorded.",
            );
          }
          throw error;
        });

      paymentId = payment.id;
    }

    const source =
      input.method === "INSTAPAY" ? EnrollmentSource.INSTAPAY : EnrollmentSource.MANUAL;

    if (existing) {
      // Restored on the same row, so the student's history stays one line
      // rather than becoming two enrolments that both claim the same course.
      // The old payment is left attached when this grant brings no new one:
      // revoking never took it away, and it is still the record of what was
      // paid.
      await tx.enrollment.update({
        where: { id: existing.id },
        data: {
          revokedAt: null,
          revokeReason: null,
          // The date access came back. `createdAt` still says when the row
          // was first made, which is not what "Granted" on the page means.
          grantedAt: new Date(),
          source,
          grantedById: context.actorId,
          note: input.note ?? null,
          ...(paymentId === null ? {} : { paymentId }),
        },
      });
    } else {
      await tx.enrollment.create({
        data: {
          userId: id,
          courseId: course.id,
          source,
          grantedById: context.actorId,
          ...(input.note === undefined ? {} : { note: input.note }),
          ...(paymentId === null ? {} : { paymentId }),
        },
      });
    }

    return { paymentId, courseId: course.id, restored: existing !== null };
  });

  await writeAuditLog({
    action: "student.access_grant",
    actorId: context.actorId,
    targetType: "User",
    targetId: id,
    meta: {
      method: input.method,
      restored: granted.restored,
      ...(input.method === "INSTAPAY"
        ? { amountCents: input.amountCents, reference: input.reference }
        : {}),
      ...(input.note === undefined ? {} : { note: input.note }),
    },
    origin: context.origin,
  });

  return { access: "enrolled" };
}

export async function revokeAccess(
  id: string,
  reason: string,
  context: StudentActionContext,
): Promise<{ access: StudentAccess }> {
  await prisma.$transaction(async (tx) => {
    await lockStudent(tx, id);

    const enrolment = await tx.enrollment.findFirst({
      where: { userId: id, revokedAt: null },
      select: { id: true },
    });

    if (!enrolment) {
      throw new AppError(409, "NOT_ENROLLED", "This student does not have access.");
    }

    // The payment is deliberately untouched. Access and money are two
    // different facts: taking the first away does not unmake the second, and
    // a refund is its own action with its own record.
    await tx.enrollment.update({
      where: { id: enrolment.id },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  });

  await writeAuditLog({
    action: "student.access_revoke",
    actorId: context.actorId,
    targetType: "User",
    targetId: id,
    meta: { reason },
    origin: context.origin,
  });

  const student = await findStudent(id);
  return { access: accessOf({ status: student.status, enrolledAt: null }) };
}

/* -- suspending ------------------------------------------------------------ */

export async function suspendStudent(
  id: string,
  reason: string,
  context: StudentActionContext,
): Promise<{ access: StudentAccess; alreadySuspended: boolean }> {
  const result = await prisma.$transaction(async (tx) => {
    await lockStudent(tx, id);

    const student = await tx.user.findUniqueOrThrow({
      where: { id },
      select: { status: true },
    });

    // Suspending twice is not an error and not a second event: the account is
    // already suspended, and overwriting the first reason would throw away
    // the one that explains why.
    if (student.status === UserStatus.SUSPENDED) return { revoked: 0, already: true };

    await tx.user.update({
      where: { id },
      data: {
        status: UserStatus.SUSPENDED,
        suspendedAt: new Date(),
        suspendReason: reason,
      },
    });

    // In the same transaction as the status change, so there is no instant
    // in which the account is suspended but its sessions are still live.
    // `requireAuth` reads the user row on every request, so the next request
    // from any of their devices fails either way — this makes the refresh
    // fail too, which is what actually signs them out.
    const revoked = await tx.session.updateMany({
      where: { userId: id, kind: SessionKind.STUDENT, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "suspended" },
    });

    return { revoked: revoked.count, already: false };
  });

  if (!result.already) {
    await writeAuditLog({
      action: "student.suspend",
      actorId: context.actorId,
      targetType: "User",
      targetId: id,
      meta: { reason, revokedSessions: result.revoked },
      origin: context.origin,
    });
  }

  return { access: "suspended", alreadySuspended: result.already };
}

export async function unsuspendStudent(
  id: string,
  context: StudentActionContext,
): Promise<{ access: StudentAccess; alreadyActive: boolean }> {
  const already = await prisma.$transaction(async (tx) => {
    await lockStudent(tx, id);

    const student = await tx.user.findUniqueOrThrow({
      where: { id },
      select: { status: true },
    });

    if (student.status === UserStatus.ACTIVE) return true;

    // The reason is cleared with the suspension it explains: keeping it would
    // leave an active account carrying words about why it was stopped.
    // The audit row keeps the history.
    await tx.user.update({
      where: { id },
      data: { status: UserStatus.ACTIVE, suspendedAt: null, suspendReason: null },
    });

    return false;
  });

  if (!already) {
    await writeAuditLog({
      action: "student.unsuspend",
      actorId: context.actorId,
      targetType: "User",
      targetId: id,
      origin: context.origin,
    });
  }

  const student = await findStudent(id);
  const enrolment = await prisma.enrollment.findFirst({
    where: { userId: id, revokedAt: null },
    select: { createdAt: true },
  });

  return {
    access: accessOf({ status: student.status, enrolledAt: enrolment?.createdAt ?? null }),
    alreadyActive: already,
  };
}

/* -- devices --------------------------------------------------------------- */

export async function resetStudentDevices(
  id: string,
  context: StudentActionContext,
): Promise<{ revokedSessions: number }> {
  await findStudent(id);

  // The shared one, so support and the dashboard do the same thing: revoke
  // every live session *and* clear the seven-day wait, which is the half
  // people forget and the half that leaves someone locked out.
  const revokedSessions = await resetDevices(id, context.actorId, context.origin);
  return { revokedSessions };
}

export async function signOutStudentDevice(
  id: string,
  sessionId: string,
  context: StudentActionContext,
): Promise<{ revoked: boolean }> {
  await findStudent(id);

  // Scoped to this student: a session id from another account must not be
  // reachable by putting it in this URL.
  const result = await prisma.session.updateMany({
    where: { id: sessionId, userId: id, kind: SessionKind.STUDENT, revokedAt: null },
    data: { revokedAt: new Date(), revokeReason: "admin_signed_out_device" },
  });

  if (result.count === 0) {
    throw new AppError(404, "DEVICE_NOT_FOUND", "That device is not signed in.");
  }

  // Deliberately not touching `lastDeviceRemovalAt`: the cooldown is a limit
  // on how often the *student* swaps devices, and the owner ending one
  // session is neither a swap nor a reason to start or clear that clock.
  await writeAuditLog({
    action: "student.device_sign_out",
    actorId: context.actorId,
    targetType: "Session",
    targetId: sessionId,
    meta: { studentId: id },
    origin: context.origin,
  });

  return { revoked: true };
}

/* -- the export ------------------------------------------------------------ */

/**
 * One CSV cell.
 *
 * Two separate jobs, and they are often confused:
 *
 * **Quoting** is RFC 4180 — a field holding a comma, a quote or a newline is
 * wrapped in quotes and its own quotes are doubled. Without it, a student
 * called "Ali, Mohamed" silently becomes two columns.
 *
 * **Neutralising** is about the spreadsheet, not the format. Excel and Sheets
 * treat a cell beginning `=`, `+`, `-`, `@` or a tab as a formula, so a name
 * of `=HYPERLINK("http://…")` runs when the owner opens their own export.
 * The fix below is a leading apostrophe, which is the documented escape: it
 * survives the quoting, a reopened file and a paste into another sheet. A
 * leading space does not — a spreadsheet that trims before it parses sees the
 * formula again — so the apostrophe is what this does.
 */
function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";

  const text = String(value);

  /*
   * A cell that opens with =, +, -, @ or a tab is a formula to Excel and to
   * Sheets, so a student named `=HYPERLINK("http://evil.test")` would run
   * when the owner opened their own export.
   *
   * An apostrophe rather than a leading space. A space works until it does
   * not: Excel drops leading spaces when the file is pasted, when "Text to
   * Columns" is used, and in several of its CSV import paths — and the
   * formula comes back. The apostrophe is the documented escape and it
   * survives all of those.
   *
   * It is not free: Excel hides a leading apostrophe it added itself, but a
   * file it is merely opening shows the character in the cell. The cell reads
   * `'=1+1` rather than `=1+1`. That is the trade — a visible apostrophe on
   * the handful of cells that start with one of these characters, against a
   * formula running when the owner opens their own export.
   *
   * The leading spaces are looked past for the same reason: "   =cmd" is a
   * formula to anything that trims first.
   */
  const dangerous = /^[ \t]*[=+\-@\t\r]/.test(text);
  const prepared = dangerous ? `'${text}` : text;

  return /[",\n\r]/.test(prepared) ? `"${prepared.replaceAll('"', '""')}"` : prepared;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  // CRLF, which is what RFC 4180 says and what Excel on Windows expects.
  return `${cells.map(csvCell).join(",")}\r\n`;
}

const EXPORT_HEADER = [
  "Name",
  "Email",
  "Access",
  "Amount paid (EGP)",
  "Method",
  "Joined",
  "Last active",
  `Devices (${ACTIVITY_DAYS} days)`,
];

/** An ISO day, which sorts correctly in a spreadsheet and is unambiguous. */
function csvDate(value: Date | null): string {
  return value ? value.toISOString().slice(0, 10) : "";
}

/** Piastres as pounds, exactly: integer arithmetic, never a division. */
function egp(amountCents: number | null): string {
  if (amountCents === null) return "";
  const sign = amountCents < 0 ? "-" : "";
  const absolute = Math.abs(amountCents);
  return `${sign}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

/**
 * The current view as a CSV, a batch at a time.
 *
 * An async generator rather than a string: the caller writes each chunk to
 * the response as it arrives, so the memory this costs is one batch and not
 * one export. Five thousand students is nothing; the point is that fifty
 * thousand is also nothing.
 */
export async function* exportStudents(query: StudentExportQuery): AsyncGenerator<string> {
  const flaggedIds = await allFlaggedIds();
  const flagged = new Set(flaggedIds);

  const where: Prisma.UserWhereInput = {
    ...STUDENTS,
    ...searchWhere(query.q),
    ...filterWhere(query.filter, flaggedIds),
  };

  // The byte-order mark. Excel opens a UTF-8 file without one as the local
  // code page, which turns every Arabic name into mojibake — the single most
  // common complaint about exports, and three bytes to prevent.
  yield "\uFEFF";
  yield csvRow(EXPORT_HEADER);

  let cursor: string | undefined;
  let written = 0;

  while (written < EXPORT_LIMIT) {
    const batch = await prisma.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: EXPORT_BATCH,
      // Keyset paging, not `skip`: `skip` makes the database count past every
      // row it has already sent, so the last batch of a long export costs the
      // most. A cursor costs the same every time.
      ...(cursor === undefined ? {} : { cursor: { id: cursor }, skip: 1 }),
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        createdAt: true,
        lastLoginAt: true,
        // Revoked ones too: what a student paid is still true after their
        // access was taken away, and a column of blanks beside refunded
        // students is the file quietly losing the money.
        enrollments: {
          orderBy: { grantedAt: "desc" },
          select: {
            grantedAt: true,
            revokedAt: true,
            source: true,
            payment: { select: { amountCents: true } },
          },
          take: 1,
        },
      },
    });

    if (batch.length === 0) break;

    const ids = batch.map((row) => row.id);
    const [devices, lastSeen] = await Promise.all([distinctDevicesFor(ids), lastSeenFor(ids)]);

    for (const row of batch) {
      const enrolment = row.enrollments[0];
      const access = accessOf({
        status: row.status,
        enrolledAt: enrolment?.revokedAt === null ? enrolment.grantedAt : null,
      });

      yield csvRow([
        row.name,
        row.email,
        flagged.has(row.id) ? `${access} (flagged)` : access,
        egp(enrolment?.payment?.amountCents ?? null),
        enrolment?.source ?? "",
        csvDate(row.createdAt),
        csvDate(lastActive(lastSeen.get(row.id), row.lastLoginAt)),
        devices.get(row.id) ?? 0,
      ]);
    }

    written += batch.length;
    cursor = batch[batch.length - 1]?.id;
    if (batch.length < EXPORT_BATCH) break;
  }
}

/** Distinct devices in the window, for a batch of students, in one query. */
async function distinctDevicesFor(ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();

  const from = since(ACTIVITY_DAYS);
  const rows = await prisma.$queryRaw<{ userId: string; devices: number }[]>`
    SELECT seen."userId", COUNT(DISTINCT seen."deviceId")::int AS "devices"
    FROM (
      SELECT "userId", "deviceId" FROM "Session"
      WHERE ${DEVICE_WINDOW.sessionColumn} >= ${from} AND "userId" IN (${Prisma.join(ids)})
      UNION ALL
      SELECT "userId", "deviceId" FROM "DeviceAttempt"
      WHERE ${DEVICE_WINDOW.attemptColumn} >= ${from} AND "userId" IN (${Prisma.join(ids)})
    ) AS seen
    GROUP BY seen."userId"
  `;

  return new Map(rows.map((row) => [row.userId, row.devices]));
}

/** The name the browser saves it under. */
export function exportFilename(query: StudentExportQuery): string {
  const day = new Date().toISOString().slice(0, 10);
  return `students-${query.filter}-${day}.csv`;
}

export async function recordExport(
  query: StudentExportQuery,
  context: StudentActionContext,
): Promise<void> {
  await writeAuditLog({
    action: "student.export",
    actorId: context.actorId,
    targetType: "User",
    meta: {
      filter: query.filter,
      // The search term is the owner's own words about their own students,
      // and knowing what was looked for is half of knowing what was taken.
      ...(query.q === undefined ? {} : { search: query.q }),
    },
    origin: context.origin,
  });
}
