import { Dialog, DialogPrimary, DialogSecondary } from "../../components/admin/Dialog";
import { postResetDevices, type StudentDetail } from "../../features/admin/students.api";
import { useI18n } from "../../i18n/useAdminI18n";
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
  const { t } = useI18n();
  const words = t.admin.students.resetDevices;

  const action = useStudentAction({ studentName: student.name, onDone, onClash });

  return (
    <Dialog
      title={words.title}
      onClose={onClose}
      footer={
        <>
          <DialogSecondary onClick={onClose}>{t.admin.common.cancel}</DialogSecondary>
          <DialogPrimary
            pending={action.pending}
            pendingLabel={words.pending}
            onClick={() => {
              void action.run(
                () => postResetDevices(student.id),
                words.done(student.name),
              );
            }}
          >
            {words.submit}
          </DialogPrimary>
        </>
      }
    >
      <p className="m-0 text-[14px] leading-[1.5] text-muted">{words.body(student.name)}</p>

      {action.problem !== null && (
        <p role="alert" className="m-0 mt-3 text-[13px] text-danger">
          {action.problem}
        </p>
      )}
    </Dialog>
  );
}
