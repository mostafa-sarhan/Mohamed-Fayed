import { useState } from "react";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { postSuspend, postUnsuspend, type StudentDetail } from "../../features/admin/students.api";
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
  const lifting = student.access === "suspended";
  const [reason, setReason] = useState("");
  const action = useStudentAction({ studentName: student.name, onDone, onClash });

  function submit(event: React.FormEvent): void {
    event.preventDefault();
    if (lifting) {
      void action.run(() => postUnsuspend(student.id), `${student.name} can sign in again.`);
    } else {
      void action.run(
        () => postSuspend(student.id, reason.trim()),
        `${student.name} was suspended and signed out of every device.`,
      );
    }
  }

  const ready = lifting || reason.trim().length > 0;

  return (
    <Dialog
      title={lifting ? `Lift the suspension on ${student.name}?` : `Suspend ${student.name}?`}
      onClose={onClose}
      footer={
        <>
          <DialogSecondary onClick={onClose}>Cancel</DialogSecondary>
          <DialogPrimary
            form="suspend-student"
            tone={lifting ? "accent" : "danger"}
            pending={action.pending}
            pendingLabel={lifting ? "Lifting…" : "Suspending…"}
            disabled={!ready}
          >
            {lifting ? "Lift suspension" : "Suspend account"}
          </DialogPrimary>
        </>
      }
    >
      <form id="suspend-student" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <p className="m-0 text-[14px] leading-[1.5] text-muted">
          {lifting
            ? "They'll be able to sign in again. Their access and payments are unchanged — they were never taken away."
            : "They'll be signed out of every device and can't sign in until you lift the suspension. Their payment stays as it is."}
        </p>

        {!lifting && (
          <ReasonField
            id="suspend-reason"
            value={reason}
            onChange={setReason}
            placeholder="Account shared — 5 devices in 30 days."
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
