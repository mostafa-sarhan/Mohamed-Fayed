/**
 * Giving a student access to the course, and taking it away.
 */
import {
  EnrollmentSource,
  PaymentProvider,
  PaymentStatus,
  Prisma,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { AppError } from "../../../../utils/app-error.js";
import { compareForm, type GrantAccessInput } from "../../schemas/students.schema.js";
import {
  accessOf,
  findStudent,
  lockStudent,
  type StudentAccess,
  type StudentActionContext,
} from "./rules.js";

/* -- granting access ------------------------------------------------------- */

/**
 * One InstaPay reference, in the one form it is compared in.
 *
 * `compareForm` is the fold: digits to 0-9, letters upper-cased, everything
 * else dropped. So "ab 12 cd", "AB-12-CD", "AB/12/CD" and the same reference
 * typed on an Arabic keyboard are one transfer. The owner's own text is kept
 * separately, in the payment's note, because that is what they will hold
 * against their bank statement.
 *
 * The `instapay:` prefix is what keeps this out of the way of the card
 * provider. `Payment.providerRef` is unique across every provider — that is
 * what stops a replayed webhook creating a second payment — so an InstaPay
 * reference and an XPay transaction id live in the same column. Namespacing
 * means a card transaction whose id happens to read "AB12CD" cannot collide
 * with a transfer of the same name, and cannot be used to block one.
 */
function normaliseReference(reference: string): string {
  return `instapay:${compareForm(reference)}`;
}

/** The course access is granted to. There is one; this is where that is assumed. */
async function theCourse(tx: Prisma.TransactionClient) {
  const course = await tx.course.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true, title: true, priceCents: true, currency: true },
  });

  if (!course) {
    throw new AppError(409, "NO_COURSE", "There is no course to give access to yet.");
  }

  return course;
}

export type GrantResult = { access: StudentAccess };

export async function grantAccess(
  id: string,
  input: GrantAccessInput,
  context: StudentActionContext,
): Promise<GrantResult> {
  const granted = await prisma.$transaction(async (tx) => {
    await lockStudent(tx, id);

    const student = await tx.user.findUniqueOrThrow({
      where: { id },
      select: { status: true },
    });

    // A suspended student has no access by definition, so granting it would
    // produce a row that says "enrolled" about someone who cannot sign in.
    // Lifting the suspension first is the honest order.
    if (student.status === UserStatus.SUSPENDED) {
      throw new AppError(
        409,
        "STUDENT_SUSPENDED",
        "Lift the suspension before giving access.",
      );
    }

    const course = await theCourse(tx);

    const existing = await tx.enrollment.findUnique({
      where: { userId_courseId: { userId: id, courseId: course.id } },
      select: { id: true, revokedAt: true, paymentId: true },
    });

    if (existing && existing.revokedAt === null) {
      throw new AppError(409, "ALREADY_ENROLLED", "This student already has access.");
    }

    let paymentId: string | null = null;

    if (input.method === "INSTAPAY") {
      const providerRef = normaliseReference(input.reference);

      const clash = await tx.payment.findUnique({
        where: { providerRef },
        select: { id: true },
      });

      // Checked rather than caught, so the message can name the problem. The
      // unique index behind it is still the thing that guarantees it: two
      // requests racing past this check meet the index instead, and the
      // catch below turns that into the same answer.
      if (clash) {
        throw new AppError(
          409,
          "REFERENCE_USED",
          "That InstaPay reference has already been recorded.",
        );
      }

      const payment = await tx.payment
        .create({
          data: {
            userId: id,
            courseId: course.id,
            provider: PaymentProvider.INSTAPAY,
            providerRef,
            amountCents: input.amountCents,
            currency: course.currency,
            status: PaymentStatus.PAID,
            paidAt: new Date(),
            note: input.reference,
            recordedById: context.actorId,
          },
          select: { id: true },
        })
        .catch((error: unknown) => {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === "P2002"
          ) {
            throw new AppError(
              409,
              "REFERENCE_USED",
              "That InstaPay reference has already been recorded.",
            );
          }
          throw error;
        });

      paymentId = payment.id;
    }

    /*
     * Any transfer this student was still waiting on is closed.
     *
     * The owner giving access by hand *is* the decision — whether he found
     * the money or decided to let them in anyway. Leaving the old request
     * PENDING would keep a launch place and a coupon use held against
     * somebody who already has the course, and would leave a row in the
     * review queue asking a question that has just been answered.
     *
     * CANCELLED rather than FAILED: nothing went wrong and the student is
     * not told anything. The row stays, because the order number is what
     * they would both quote if it ever came up.
     */
    await tx.payment.updateMany({
      where: {
        userId: id,
        status: PaymentStatus.PENDING,
        // Not the payment this grant is creating, which is already PAID.
        ...(paymentId === null ? {} : { id: { not: paymentId } }),
      },
      data: { status: PaymentStatus.CANCELLED, holdsUntil: null },
    });

    const source =
      input.method === "INSTAPAY" ? EnrollmentSource.INSTAPAY : EnrollmentSource.MANUAL;

    if (existing) {
      // Restored on the same row, so the student's history stays one line
      // rather than becoming two enrolments that both claim the same course.
      // The old payment is left attached when this grant brings no new one:
      // revoking never took it away, and it is still the record of what was
      // paid.
      await tx.enrollment.update({
        where: { id: existing.id },
        data: {
          revokedAt: null,
          revokeReason: null,
          // The date access came back. `createdAt` still says when the row
          // was first made, which is not what "Granted" on the page means.
          grantedAt: new Date(),
          source,
          grantedById: context.actorId,
          note: input.note ?? null,
          ...(paymentId === null ? {} : { paymentId }),
        },
      });
    } else {
      await tx.enrollment.create({
        data: {
          userId: id,
          courseId: course.id,
          source,
          grantedById: context.actorId,
          ...(input.note === undefined ? {} : { note: input.note }),
          ...(paymentId === null ? {} : { paymentId }),
        },
      });
    }

    return { paymentId, courseId: course.id, restored: existing !== null };
  });

  await writeAuditLog({
    action: "student.access_grant",
    actorId: context.actorId,
    targetType: "User",
    targetId: id,
    meta: {
      method: input.method,
      restored: granted.restored,
      ...(input.method === "INSTAPAY"
        ? { amountCents: input.amountCents, reference: input.reference }
        : {}),
      ...(input.note === undefined ? {} : { note: input.note }),
    },
    origin: context.origin,
  });

  return { access: "enrolled" };
}

export async function revokeAccess(
  id: string,
  reason: string,
  context: StudentActionContext,
): Promise<{ access: StudentAccess }> {
  await prisma.$transaction(async (tx) => {
    await lockStudent(tx, id);

    const enrolment = await tx.enrollment.findFirst({
      where: { userId: id, revokedAt: null },
      select: { id: true },
    });

    if (!enrolment) {
      throw new AppError(409, "NOT_ENROLLED", "This student does not have access.");
    }

    // The payment is deliberately untouched. Access and money are two
    // different facts: taking the first away does not unmake the second, and
    // a refund is its own action with its own record.
    await tx.enrollment.update({
      where: { id: enrolment.id },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  });

  await writeAuditLog({
    action: "student.access_revoke",
    actorId: context.actorId,
    targetType: "User",
    targetId: id,
    meta: { reason },
    origin: context.origin,
  });

  const student = await findStudent(id);
  return { access: accessOf({ status: student.status, enrolledAt: null }) };
}
