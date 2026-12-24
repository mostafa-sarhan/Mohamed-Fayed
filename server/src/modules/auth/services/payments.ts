/**
 * What this student has paid, for their own account page.
 *
 * Read-only, and only a student's own rows. No provider is contacted and
 * nothing can be started from here — taking a payment is a later stage, done
 * with the owner awake. This is the history of what already happened.
 */

import { PaymentStatus } from "@prisma/client";
import { prisma } from "../../../config/prisma.js";

export type StudentPayment = {
  id: string;
  courseTitle: string;
  amountCents: number;
  currency: string;
  /** How it was paid, as a word the client turns into its own sentence. */
  provider: string;
  paidAt: string;
};

/**
 * Only payments that went through.
 *
 * A pending transfer and a failed card are the owner's business, not a line
 * on a student's account: "EGP 4,000 — failed" on your own page reads as a
 * charge you are not sure about, and the honest answer to "did it work?" is
 * the access itself, which is on the same page.
 */
export async function paymentsOf(userId: string): Promise<StudentPayment[]> {
  const rows = await prisma.payment.findMany({
    where: { userId, status: PaymentStatus.PAID, paidAt: { not: null } },
    orderBy: { paidAt: "desc" },
    select: {
      id: true,
      amountCents: true,
      currency: true,
      provider: true,
      paidAt: true,
      course: { select: { title: true } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    courseTitle: row.course.title,
    amountCents: row.amountCents,
    currency: row.currency,
    provider: row.provider,
    // Non-null by the `where` above; the cast is the query's promise, not a
    // guess about the data.
    paidAt: (row.paidAt as Date).toISOString(),
  }));
}
