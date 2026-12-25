import { useState } from "react";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { postSuspend, postUnsuspend, type StudentDetail } from "../../features/admin/students.api";
import { useI18n } from "../../i18n/useAdminI18n";
import { ReasonField } from "./ReasonField";
import { useStudentAction } from "./useStudentAction";

/**
 * Stopping an account, and starting it again.
 *
 * One dialog for both directions, because they are one decision seen from
 * two sides and the page reaches for whichever applies. Lifting asks for
 * nothing: the reason that matters is the one recorded when it was stopped,
 * and that is kept in the audit trail.
 */
export function SuspendDialog({
  student,
  onClose,
  onDone,
  onClash,
}: {
  student: StudentDetail;
  onClose: () => void;
  onDone: (updated: StudentDetail, said: string) => void;
  onClash: (said: string) => void;
}) {
  const { t } = useI18n();
  const words = t.admin.students.suspend;

  const lifting = student.access === "suspended";
  const [reason, setReason] = useState("");
  const action = useStudentAction({ studentName: student.name, onDone, onClash });

  function submit(event: React.FormEvent): void {
    event.preventDefault();
    if (lifting) {
      void action.run(() => postUnsuspend(student.id), words.liftDone(student.name));
    } else {
      void action.run(
        () => postSuspend(student.id, reason.trim()),
        words.done(student.name),
      );
    }
  }

  const ready = lifting || reason.trim().length > 0;

  return (
    <Dialog
      title={lifting ? words.liftTitle(student.name) : words.title(student.name)}
      onClose={onClose}
      footer={
        <>
          <DialogSecondary onClick={onClose}>{t.admin.common.cancel}</DialogSecondary>
          <DialogPrimary
            form="suspend-student"
            tone={lifting ? "accent" : "danger"}
            pending={action.pending}
            pendingLabel={lifting ? words.liftPending : words.pending}
            disabled={!ready}
          >
            {lifting ? words.liftSubmit : words.submit}
          </DialogPrimary>
        </>
      }
    >
      <form id="suspend-student" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <p className="m-0 text-[14px] leading-[1.5] text-muted">
          {lifting ? words.liftBody : words.body}
        </p>

        {!lifting && (
          <ReasonField
            id="suspend-reason"
            value={reason}
            onChange={setReason}
            placeholder={words.placeholder}
          />
        )}

        {action.problem !== null && (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {action.problem}
          </p>
        )}
      </form>
    </Dialog>
  );
}
