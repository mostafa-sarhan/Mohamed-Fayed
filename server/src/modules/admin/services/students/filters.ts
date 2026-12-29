/**
 * Turning a query into a `where`, and the figures a row needs beside it.
 *
 * Shared by the list and by the CSV export, which is the same list with the
 * paging taken off — so the two cannot drift into disagreeing about what
 * "flagged" or "last active" means.
 */
import { Prisma, Role, SessionKind, UserStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { DEVICE_LIMIT } from "../../../../lib/auth/devices.js";
import { type StudentFilter } from "../../schemas/students.schema.js";
import { ACTIVITY_DAYS, DEVICE_WINDOW, since } from "./rules.js";
import { sqlTime } from "../../../../lib/time/sql.js";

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

export function searchWhere(q: string | undefined): Prisma.UserWhereInput {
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
export async function flaggedAmong(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();

  const from = since(ACTIVITY_DAYS);
  const rows = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT seen."userId"
    FROM (
      SELECT "userId", "deviceId" FROM "Session"
      WHERE ${DEVICE_WINDOW.sessionColumn} >= ${sqlTime(from)} AND "userId" IN (${Prisma.join(ids)})
      UNION ALL
      SELECT "userId", "deviceId" FROM "DeviceAttempt"
      WHERE ${DEVICE_WINDOW.attemptColumn} >= ${sqlTime(from)} AND "userId" IN (${Prisma.join(ids)})
    ) AS seen
    GROUP BY seen."userId"
    HAVING COUNT(DISTINCT seen."deviceId") >= ${FLAGGED_MIN_DEVICES}
  `;

  return new Set(rows.map((row) => row.userId));
}

/** Every flagged student id, for the counts and the "flagged" filter. */
export async function allFlaggedIds(): Promise<string[]> {
  const from = since(ACTIVITY_DAYS);
  const rows = await prisma.$queryRaw<{ userId: string }[]>`
    SELECT seen."userId"
    FROM (
      SELECT s."userId", s."deviceId" FROM "Session" s
      JOIN "User" u ON u."id" = s."userId" AND u."role" = ${Role.STUDENT}::"Role"
      WHERE s."lastSeenAt" >= ${sqlTime(from)}
      UNION ALL
      SELECT a."userId", a."deviceId" FROM "DeviceAttempt" a
      JOIN "User" u ON u."id" = a."userId" AND u."role" = ${Role.STUDENT}::"Role"
      WHERE a."createdAt" >= ${sqlTime(from)}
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
export async function lastSeenFor(ids: string[]): Promise<Map<string, Date>> {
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
export function lastActive(seen: Date | undefined, lastLoginAt: Date | null): Date | null {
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
export function filterWhere(filter: StudentFilter, flaggedIds: string[] | null): Prisma.UserWhereInput {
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
