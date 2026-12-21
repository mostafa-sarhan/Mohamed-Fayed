import type { Prisma } from "@prisma/client";
import type { Request } from "express";
import { prisma } from "../config/prisma.js";

/** Where a request came from, for the audit trail. */
export type RequestOrigin = {
  ip?: string;
  userAgent?: string;
};

export function requestOrigin(req: Request): RequestOrigin {
  const ip = req.ip;
  const userAgent = req.get("user-agent");
  return {
    ...(ip === undefined ? {} : { ip }),
    // Long enough to identify a client, short enough not to let anyone write a
    // novel into the log.
    ...(userAgent === undefined ? {} : { userAgent: userAgent.slice(0, 500) }),
  };
}

export type AuditEntry = {
  action: string;
  targetType: string;
  actorId?: string | undefined;
  targetId?: string | undefined;
  meta?: Prisma.InputJsonValue | undefined;
  origin: RequestOrigin;
};

/**
 * Writes one audit row.
 *
 * Never put a password, token or cookie in `meta`: these rows are meant to be
 * read by a person, and anything in them outlives the request.
 *
 * A failure here is logged and swallowed. Losing a log line is bad; failing a
 * sign-in that already succeeded because the log line would not write is
 * worse, and the caller has usually committed its work by this point.
 */
export async function writeAuditLog(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        action: entry.action,
        targetType: entry.targetType,
        ...(entry.actorId === undefined ? {} : { actorId: entry.actorId }),
        ...(entry.targetId === undefined ? {} : { targetId: entry.targetId }),
        ...(entry.meta === undefined ? {} : { meta: entry.meta }),
        ...(entry.origin.ip === undefined ? {} : { ip: entry.origin.ip }),
        ...(entry.origin.userAgent === undefined ? {} : { userAgent: entry.origin.userAgent }),
      },
    });
  } catch (error) {
    console.error(`Failed to write audit log "${entry.action}":`, error);
  }
}
