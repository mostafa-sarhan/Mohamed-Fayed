import { formatDay } from "../../features/admin/format-date";
import { formatEgp } from "../../features/admin/money";
import type { StudentDetail } from "../../features/admin/students.api";
import { Card, CardTitle } from "./AccountCards";
import { DetailRow } from "./StudentPage";

const METHOD_NAMES: Record<string, string> = {
  XPAY: "Card",
  INSTAPAY: "InstaPay",
  MANUAL: "Given by hand",
};

const STATUS_NAMES = {
  enrolled: "Enrolled",
  unpaid: "Unpaid",
  suspended: "Suspended",
} as const;

/** What this student can watch, what they paid for it, and when. */
export function StudentAccessCard({
  student,
  onRemove,
}: {
  student: StudentDetail;
  onRemove: () => void;
}) {
  const { enrolment, payment } = student;

  return (
    <Card>
      <div className="px-5 pb-4 pt-5">
        <CardTitle>Access</CardTitle>

        <dl className="m-0 mt-2">
          <DetailRow label="Course">{enrolment?.courseTitle ?? "—"}</DetailRow>
          <DetailRow label="Status">{STATUS_NAMES[student.access]}</DetailRow>
          <DetailRow label="Paid">
            {payment ? formatEgp(payment.amountCents, payment.currency) : "Not paid yet"}
          </DetailRow>
          <DetailRow label="Method">
            {payment
              ? (METHOD_NAMES[payment.provider] ?? payment.provider)
              : enrolment
                ? "Given by hand"
                : "—"}
          </DetailRow>
          <DetailRow label="Joined">{formatDay(student.joinedAt) ?? "—"}</DetailRow>
        </dl>

        {payment?.reference !== null && payment?.reference !== undefined && (
          <p className="mt-1 text-[13px] text-muted">Reference {payment.reference}</p>
        )}

        {enrolment?.note !== null && enrolment?.note !== undefined && enrolment.note !== "" && (
          <p className="mt-1 text-[13px] text-muted">{enrolment.note}</p>
        )}

        {/*
          Access removed is not the same as never paid, and the page says so.
          The amount above is still this student's — removing access was
          never a refund — and without this line a refunded student and one
          who never bought anything read exactly alike.
        */}
        {enrolment?.revokedAt != null && (
          <p className="mt-3 rounded-[10px] bg-soft px-3 py-2.5 text-[13px] text-muted">
            Access removed {formatDay(enrolment.revokedAt) ?? ""}
            {enrolment.revokeReason === null ? "." : `: ${enrolment.revokeReason}`}
          </p>
        )}

        {student.suspendReason !== null && (
          <p className="mt-3 rounded-[10px] bg-danger-bg px-3 py-2.5 text-[13px] text-danger">
            Suspended{student.suspendedAt === null ? "" : ` ${formatDay(student.suspendedAt) ?? ""}`}
            : {student.suspendReason}
          </p>
        )}

        {/*
          Quiet, and only when there is something to remove. The design puts
          it here rather than beside Suspend because removing access is about
          this card's subject, and because it should not sit next to the
          button the owner reaches for most.
        */}
        {student.access === "enrolled" && (
          <button
            type="button"
            onClick={onRemove}
            className="mt-3 h-11 cursor-pointer rounded-full border-0 bg-transparent px-0 text-[13px] font-semibold text-muted underline underline-offset-[3px] transition-colors duration-200 hover:text-danger nav:h-auto"
          >
            Remove access
          </button>
        )}
      </div>
    </Card>
  );
}
