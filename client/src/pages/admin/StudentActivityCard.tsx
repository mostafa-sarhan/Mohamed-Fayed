import { formatMoment } from "../../features/admin/format-date";
import type { ActivityOutcome, StudentDetail } from "../../features/admin/students.api";
import { Card, CardTitle } from "./AccountCards";

const OUTCOMES: Record<ActivityOutcome, { label: string; tone: string }> = {
  SIGNED_IN: { label: "Signed in", tone: "bg-chip text-muted" },
  RESOLVED: { label: "Swapped in", tone: "bg-ok-bg text-ok" },
  REFUSED: { label: "Refused", tone: "bg-danger-bg text-danger" },
  COOLDOWN: { label: "Cooldown", tone: "bg-warn-bg text-warn" },
};

/**
 * Where this account has been signed in from lately.
 *
 * The warning is deliberately softer than "this account is shared". Clearing
 * cookies makes a new device; so does a private window, a new browser, or a
 * phone that was replaced. The owner is the one who knows which it is, and
 * the page's job is to show them the figure, not to reach the verdict.
 */
export function StudentActivityCard({ student }: { student: StudentDetail }) {
  const { stats, activity, flagged } = student;

  return (
    <Card>
      <div className="px-5 pb-3 pt-5">
        <CardTitle>{`Device activity \u00B7 last ${stats.days} days`}</CardTitle>
      </div>

      {flagged ? (
        <div className="mx-5 mb-4 flex gap-2.5 rounded-[12px] bg-warn-bg px-3.5 py-3 text-[13px] leading-[1.5] text-warn">
          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" className="mt-px flex-none">
            <rect x="2.5" y="4.5" width="11" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M15.5 7.5h2v7h-5v-2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          <span>
            {stats.distinctDevices} different devices and {stats.refusedAttempts} refused sign-ins
            in {stats.days} days. This account may be shared.
          </span>
        </div>
      ) : (
        <p className="px-5 pb-4 text-[14px] text-muted">
          Nothing unusual. {stats.distinctDevices}{" "}
          {stats.distinctDevices === 1 ? "device" : "devices"} used,{" "}
          {stats.refusedAttempts === 0
            ? "no refused sign-ins"
            : `${stats.refusedAttempts} refused sign-ins`}
          .
        </p>
      )}

      {activity.length > 0 && (
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-t border-line">
              {["Device", "When", "Result"].map((heading) => (
                <th
                  key={heading}
                  scope="col"
                  className="px-5 py-2.5 text-left text-[13px] font-medium text-muted"
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {activity.map((row) => {
              const outcome = OUTCOMES[row.outcome];
              return (
                <tr key={row.id} className="border-t border-line">
                  <td className="px-5 py-3 text-[14px] text-ink">{row.label}</td>
                  <td className="whitespace-nowrap px-5 py-3 text-[14px] text-muted">
                    {formatMoment(row.at)}
                  </td>
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold ${outcome.tone}`}
                    >
                      {outcome.label}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}
