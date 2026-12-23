import { useState } from "react";
import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { postRevokeAccess, type StudentDetail } from "../../features/admin/students.api";
import { ReasonField } from "./ReasonField";
import { useStudentAction } from "./useStudentAction";

/**
 * Taking the course away, without taking the money away.
 *
 * The dialog says so in as many words, because the two are easy to confuse
 * and only one of them is happening: the payment record stays exactly as it
 * is, and a refund is a separate act with its own trail.
 */
export function RemoveAccessDialog({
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
  const [reason, setReason] = useState("");
  const action = useStudentAction({ studentName: student.name, onDone, onClash });

  function submit(event: React.FormEvent): void {
    event.preventDefault();
    void action.run(
      () => postRevokeAccess(student.id, reason.trim()),
      `${student.name} no longer has access.`,
    );
  }

  return (
    <Dialog
      title={`Remove ${student.name}'s access?`}
      onClose={onClose}
      footer={
        <>
          <DialogSecondary onClick={onClose}>Cancel</DialogSecondary>
          <DialogPrimary
            form="remove-access"
            tone="danger"
            pending={action.pending}
            pendingLabel="Removing…"
            disabled={reason.trim().length === 0}
          >
            Remove access
          </DialogPrimary>
        </>
      }
    >
      <form id="remove-access" onSubmit={submit} noValidate className="flex flex-col gap-4">
        <p className="m-0 text-[14px] leading-[1.5] text-muted">
          They'll lose the course straight away. The payment record stays as it is — removing
          access is not a refund.
        </p>

        <ReasonField
          id="remove-reason"
          value={reason}
          onChange={setReason}
          placeholder="Refunded by bank transfer."
        />

        {action.problem !== null && (
          <p role="alert" className="m-0 text-[13px] text-danger">
            {action.problem}
          </p>
        )}
      </form>
    </Dialog>
  );
}
