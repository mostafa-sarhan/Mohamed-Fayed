import { prisma } from "../../../config/prisma.js";

export type Health = { ok: true; db: boolean };

/** Round-trips the database so the check means something. */
async function isDatabaseReachable(): Promise<boolean> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return true;
  } catch (error) {
    console.error("Health check: database unreachable:", error);
    return false;
  }
}

export async function getHealth(): Promise<Health> {
  return { ok: true, db: await isDatabaseReachable() };
}
