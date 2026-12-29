import { useState } from "react";
import { describeAccountError } from "../../features/admin/account-errors";
import { formatLastSeen, formatShortDay } from "../../features/admin/format-date";
import { deleteStudentDevice, type StudentDetail } from "../../features/admin/students.api";
import { isMissing } from "../../features/admin/useStudentList";
import { useI18n } from "../../i18n/useAdminI18n";
import { Card, CardTitle } from "./AccountCards";

/**
 * Which devices this student is signed in on, and the way to end one.
 *
 * Signing one out acts at once — no confirmation. It is the one action here
 * that is small, obvious and immediately undoable by the student simply
 * signing in again, so a dialog in front of it would be ceremony.
 */
export function StudentDevicesCard({
  student,
  onChanged,
  onClash,
  onMessage,
}: {
  student: StudentDetail;
  onChanged: (updated: StudentDetail, said: string) => void;
  onClash: (said: string) => void;
  onMessage: (said: string) => void;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.students.one.devices;
  const clock = t.admin.time;
  const numbers = new Intl.NumberFormat(locale);

  const [busyId, setBusyId] = useState<string | null>(null);

  async function signOut(sessionId: string, label: string): Promise<void> {
    if (busyId !== null) return;
    setBusyId(sessionId);

    try {
      const updated = await deleteStudentDevice(student.id, sessionId);
      onChanged(updated, words.wasSignedOut(label));
    } catch (thrown) {
      // Already gone: another tab, or the student signed out themselves.
      // That is the outcome being asked for, so it is said plainly and the
      // page is refreshed rather than shown an error.
      if (isMissing(thrown)) onClash(words.wasAlreadySignedOut(label));
      else
        onMessage(describeAccountError(thrown, t.admin.errors).message ?? t.admin.errors.generic);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-5">
        <CardTitle>{words.title}</CardTitle>
        <p className="flex-none text-[13px] text-muted">
          {t.admin.students.table.ofLimit(
            numbers.format(student.devices.length),
            numbers.format(student.deviceLimit),
          )}
        </p>
      </div>

      {student.devices.length === 0 ? (
        <p className="border-t border-line px-5 py-4 text-[14px] text-muted">{words.none}</p>
      ) : (
        student.devices.map((device) => (
          <div
            key={device.id}
            className="flex items-center gap-3 border-t border-line px-5 py-3.5"
          >
            <div className="min-w-0 flex-1">
              {/* The browser's own name for itself, Latin on an Arabic page:
                  its own order, on the row's own side. See CourseModuleCard. */}
              <p className="truncate text-start text-[14px] font-semibold text-ink">
                <bdi dir="auto">{device.label}</bdi>
              </p>
              <p className="mt-0.5 text-[13px] text-muted">
                {clock.active(formatLastSeen(device.lastSeenAt, locale, clock))}
              </p>
            </div>

            <button
              type="button"
              disabled={busyId !== null}
              onClick={() => void signOut(device.id, device.label)}
              className="h-11 flex-none cursor-pointer rounded-full border-0 bg-chip px-3.5 text-[13px] font-semibold text-ink transition-colors duration-200 hover:bg-line disabled:cursor-not-allowed disabled:opacity-50 nav:h-[34px]"
            >
              {busyId === device.id ? words.signingOut : words.signOut}
            </button>
          </div>
        ))
      )}

      {student.cooldownUntil !== null && (
        <p className="border-t border-line px-5 py-3 text-[13px] text-warn">
          {words.cooldown(formatShortDay(student.cooldownUntil, locale) ?? clock.recently)}
        </p>
      )}
    </Card>
  );
}
