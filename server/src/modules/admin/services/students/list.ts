/**
 * The students page: one page of rows, and the counts beside the filters.
 *
 * **The list never asks a question per row.** Twenty-five students must cost
 * the same number of queries as one. Everything a row needs that is not on
 * the user row — the enrolment, the payment, the device count — is fetched
 * for the whole page at once and joined in memory.
 */
import { Prisma, SessionKind } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { DEVICE_LIMIT } from "../../../../lib/auth/devices.js";
import {
  PAGE_SIZE,
  type StudentFilter,
  type StudentListQuery,
} from "../../schemas/students.schema.js";
import { accessOf, STUDENTS, type StudentAccess } from "./rules.js";
import { allFlaggedIds, filterWhere, lastActive, lastSeenFor, searchWhere } from "./filters.js";
import { displayName } from "../../../../lib/display-name.js";

/* -- finding them ---------------------------------------------------------- */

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
      // No name is the ordinary case now: signing up takes an email and a
      // password. The email is what the owner would search for anyway.
      name: displayName(row),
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
