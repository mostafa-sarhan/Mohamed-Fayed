import { PrismaClient } from "@prisma/client";
import { env } from "./env.js";

// One client for the process. tsx watch reloads the module on change, so in
// development we keep the instance on globalThis to avoid piling up pools.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (env.NODE_ENV === "development") globalForPrisma.prisma = prisma;
