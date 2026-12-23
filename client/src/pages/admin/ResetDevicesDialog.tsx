import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { postResetDevices, type StudentDetail } from "../../features/admin/students.api";
import { useStudentAction } from "./useStudentAction";

/**
 * Clearing a student's devices, for when they are genuinely stuck.
 *
 * It asks first, and it says both halves of what it does. Signing them out
 * is the obvious half; clearing the seven-day wait is the half that actually
 * helps, and the half nobody would guess from the button's name.
 */
export function ResetDevicesDialog({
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
  const action = useStudentAction({ studentName: student.name, onDone, onClash });

  return (
    <Dialog
      title="Reset their devices?"
      onClose={onClose}
      footer={
        <>
          <DialogSecondary onClick={onClose}>Cancel</DialogSecondary>
          <DialogPrimary
            pending={action.pending}
            pendingLabel="Resetting…"
            onClick={() => {
              void action.run(
                () => postResetDevices(student.id),
                `${student.name}'s devices were reset.`,
              );
            }}
          >
            Reset devices
          </DialogPrimary>
        </>
      }
    >
      <p className="m-0 text-[14px] leading-[1.5] text-muted">
        {student.name} will be signed out everywhere, and can sign in on new devices straight away
        without waiting seven days. Their access and payments are unchanged.
      </p>

      {action.problem !== null && (
        <p role="alert" className="m-0 mt-3 text-[13px] text-danger">
          {action.problem}
        </p>
      )}
    </Dialog>
  );
}
