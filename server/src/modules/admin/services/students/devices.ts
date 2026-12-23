/**
 * A student's devices, from the owner's side.
 */
import { SessionKind } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { AppError } from "../../../../utils/app-error.js";
import { resetDevices } from "../../../auth/services/devices.service.js";
import { findStudent, type StudentActionContext } from "./rules.js";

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
