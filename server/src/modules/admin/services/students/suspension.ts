/**
 * Suspending an account, and letting it back in.
 */
import { SessionKind, UserStatus } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import {
  accessOf,
  findStudent,
  lockStudent,
  type StudentAccess,
  type StudentActionContext,
} from "./rules.js";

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
