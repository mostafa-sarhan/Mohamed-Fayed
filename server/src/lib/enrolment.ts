import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";

/**
 * Does this person have access to the course right now?
 *
 * One definition, in one place, because three parts of the site are about to
 * ask it and they must not disagree: the sign-in answer, which decides where
 * the browser goes next; `/auth/me`, which decides what the navbar says; and
 * the student's course itself, which decides whether a lesson plays.
 *
 * **An enrolment that has not been revoked.** Not "has paid" — the owner
 * grants access by hand too, and a free grant is access. Not "the course is
 * published" either: publishing decides whether new people can find and buy
 * the course, and someone who already has it keeps what they have.
 *
 * Revoking is a column rather than a delete precisely so the history of who
 * had access when survives, which is why `revokedAt: null` and not the
 * presence of a row is the question.
 */
export function hasLiveEnrollment(
  userId: string,
  client: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<boolean> {
  return client.enrollment
    .count({ where: { userId, revokedAt: null } })
    .then((count) => count > 0);
}
