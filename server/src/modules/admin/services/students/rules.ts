/**
 * The rules every part of the students pages obeys.
 *
 * What "enrolled", "unpaid" and "suspended" mean, the windows the device and
 * activity figures are measured over, and the two lookups every action starts
 * with. The rest — how a list is filtered, what the CSV contains — is built on
 * top of these, in the files beside this one.
 *
 * **Access has one definition.** `accessOf` below is it, and the filters, the
 * counts, the list, the detail and the CSV all go through it. The temptation
 * in a folder like this is to write the rule once in SQL for the filters and
 * again in TypeScript for the rows; they then disagree the first time anyone
 * changes one, and the count at the top of the page stops matching the rows
 * underneath it.
 */
import { Prisma, Role, UserStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { type RequestOrigin } from "../../../../lib/audit.js";
import { AppError } from "../../../../utils/app-error.js";

/* -- the rules ------------------------------------------------------------- */

/** The window the flag and the activity list both look back over. */
export const ACTIVITY_DAYS = 30;

export type StudentAccess = "enrolled" | "unpaid" | "suspended";

/**
 * The one definition of access, in its one order.
 *
 * Suspended wins over everything: a suspended student cannot watch the course
 * whatever they paid, so showing them as "Enrolled" would be telling the
 * owner something that is not true. Below that, an enrolment that has not
 * been revoked is access, and anything else is unpaid.
 */
export function accessOf(row: { status: UserStatus; enrolledAt: Date | null }): StudentAccess {
  if (row.status === UserStatus.SUSPENDED) return "suspended";
  return row.enrolledAt === null ? "unpaid" : "enrolled";
}

export function since(days: number): Date {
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
export const DEVICE_WINDOW = {
  sessionColumn: Prisma.sql`"lastSeenAt"`,
  attemptColumn: Prisma.sql`"createdAt"`,
};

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

/**
 * Everyone this module can see.
 *
 * `STUDENT` only, and it is the first clause of every query here. The owner's
 * own row is not a student, so asking for it by id finds nothing and gets the
 * same 404 as an id that was never real — which is the answer we want, since
 * these routes can suspend people.
 */
export const STUDENTS: Prisma.UserWhereInput = { role: Role.STUDENT };

export async function findStudent(id: string) {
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
export async function lockStudent(tx: Prisma.TransactionClient, id: string): Promise<void> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "User"
    WHERE "id" = ${id} AND "role" = ${Role.STUDENT}::"Role"
    FOR UPDATE
  `;

  if (locked.length === 0) throw studentNotFound();
}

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
