import { formatDay } from "../../features/admin/format-date";
import { formatEgp } from "../../features/admin/money";
import type { StudentDetail } from "../../features/admin/students.api";
import { isolate } from "../../i18n/isolate";
import { useI18n } from "../../i18n/useAdminI18n";
import type { AdminDictionary } from "../../i18n/types";
import { Card, CardTitle } from "./AccountCards";
import { DetailRow } from "./DetailRow";

/** The provider as the owner would name it, not as the database stores it. */
function methodName(
  provider: string,
  words: AdminDictionary["admin"]["students"]["one"]["access"],
): string {
  switch (provider) {
    case "XPAY":
      return words.card;
    case "INSTAPAY":
      return words.instapay;
    case "MANUAL":
      return words.byHand;
    default:
      return provider;
  }
}

/** What this student can watch, what they paid for it, and when. */
export function StudentAccessCard({
  student,
  onRemove,
}: {
  student: StudentDetail;
  onRemove: () => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.students.one.access;

  const { enrolment, payment } = student;

  return (
    <Card>
      <div className="px-5 pb-4 pt-5">
        <CardTitle>{words.title}</CardTitle>

        <dl className="m-0 mt-2">
          <DetailRow label={words.course}>{enrolment?.courseTitle ?? "—"}</DetailRow>
          <DetailRow label={words.status}>{t.admin.students.tags[student.access]}</DetailRow>
          <DetailRow label={words.paid}>
            {payment ? formatEgp(payment.amountCents, t.admin.common, payment.currency) : words.notPaid}
          </DetailRow>
          <DetailRow label={words.method}>
            {payment ? methodName(payment.provider, words) : enrolment ? words.byHand : "—"}
          </DetailRow>
          <DetailRow label={words.joined}>{formatDay(student.joinedAt, locale) ?? "—"}</DetailRow>
        </dl>

        {payment?.reference !== null && payment?.reference !== undefined && (
          <p className="mt-1 text-[13px] text-muted">{words.reference(payment.reference)}</p>
        )}

        {enrolment?.note !== null && enrolment?.note !== undefined && enrolment.note !== "" && (
          /* The owner's own words, in whichever language they wrote them. */
          <p dir="auto" className="mt-1 text-start text-[13px] text-muted">
            {enrolment.note}
          </p>
        )}

        {/*
          Access removed is not the same as never paid, and the page says so.
          The amount above is still this student's — removing access was
          never a refund — and without this line a refunded student and one
          who never bought anything read exactly alike.
        */}
        {enrolment?.revokedAt != null && (
          /* Our sentence with his reason at the end of it, so the sentence
             follows the page and the reason is isolated inside it. */
          <p className="mt-3 rounded-[10px] bg-soft px-3 py-2.5 text-start text-[13px] text-muted">
            {words.removedOn(formatDay(enrolment.revokedAt, locale) ?? "")}
            {enrolment.revokeReason === null ? "." : `: ${isolate(enrolment.revokeReason)}`}
          </p>
        )}

        {student.suspendReason !== null && (
          <p className="mt-3 rounded-[10px] bg-danger-bg px-3 py-2.5 text-start text-[13px] text-danger">
            {student.suspendedAt === null
              ? words.suspendedNoDay
              : words.suspendedOn(formatDay(student.suspendedAt, locale) ?? "")}
            : {isolate(student.suspendReason)}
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
            {words.remove}
          </button>
        )}
      </div>
    </Card>
  );
}
