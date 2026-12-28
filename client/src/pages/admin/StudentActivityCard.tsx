import { formatMoment } from "../../features/admin/format-date";
import type { ActivityOutcome, StudentDetail } from "../../features/admin/students.api";
import { useI18n } from "../../i18n/useAdminI18n";
import type { AdminDictionary } from "../../i18n/types";
import { Card, CardTitle } from "./AccountCards";

/** The colour only; the word comes from whichever dictionary is in use. */
const TONES: Record<ActivityOutcome, string> = {
  SIGNED_IN: "bg-chip text-muted",
  RESOLVED: "bg-ok-bg text-ok",
  REFUSED: "bg-danger-bg text-danger",
  COOLDOWN: "bg-warn-bg text-warn",
};

function outcomeName(
  outcome: ActivityOutcome,
  words: AdminDictionary["admin"]["students"]["one"]["activity"],
): string {
  switch (outcome) {
    case "SIGNED_IN":
      return words.signedIn;
    case "RESOLVED":
      return words.swappedIn;
    case "REFUSED":
      return words.refused;
    case "COOLDOWN":
      return words.cooldown;
  }
}

/**
 * Where this account has been signed in from lately.
 *
 * The warning is deliberately softer than "this account is shared". Clearing
 * cookies makes a new device; so does a private window, a new browser, or a
 * phone that was replaced. The owner is the one who knows which it is, and
 * the page's job is to show them the figure, not to reach the verdict.
 */
export function StudentActivityCard({ student }: { student: StudentDetail }) {
  const { t, locale } = useI18n();
  const words = t.admin.students.one.activity;
  const keys = t.admin.students.one.keyRush;

  /*
   * `?? null` and not a plain `!== null`, because this field crosses a
   * network from a server that may be a version behind: a deployment where
   * the API has not caught up sends no `keyRush` at all, and `undefined`
   * read as "there is a note" put a crash on the owner's student page.
   */
  const keyRush = student.keyRush ?? null;

  const { stats, activity, flagged } = student;

  return (
    <Card>
      <div className="px-5 pb-3 pt-5">
        <CardTitle>{words.title(words.days(stats.days))}</CardTitle>
      </div>

      {flagged ? (
        <div className="mx-5 mb-4 flex gap-2.5 rounded-[12px] bg-warn-bg px-3.5 py-3 text-[13px] leading-[1.5] text-warn">
          <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true" className="mt-px flex-none">
            <rect x="2.5" y="4.5" width="11" height="8" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M15.5 7.5h2v7h-5v-2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
          </svg>
          <span>
            {words.flagged(
              words.differentDevices(stats.distinctDevices),
              words.refusedSignIns(stats.refusedAttempts),
              words.days(stats.days),
            )}
          </span>
        </div>
      ) : (
        <p className="px-5 pb-4 text-[14px] text-muted">
          {words.calm(
            words.devicesUsed(stats.distinctDevices),
            words.refusedSignIns(stats.refusedAttempts),
          )}
        </p>
      )}

      {/*
        One account that asked for most of the course's film keys inside a few
        minutes. A note, in the calmer of the two warning colours, saying what
        was counted and what was not done about it — the student is still
        watching, still signed in, and has not been told. The owner is the one
        who knows whether it matters.
      */}
      {keyRush !== null && (
        <div className="mx-5 mb-4 flex gap-2.5 rounded-[12px] bg-chip px-3.5 py-3 text-[13px] leading-[1.5] text-muted">
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            aria-hidden="true"
            className="mt-px flex-none"
          >
            <path
              d="M12.5 8.5a3.5 3.5 0 1 0-3.4-4.4L3.5 9.7v2.8h2.8l.9-.9v-1.5h1.5l.9-.9a3.5 3.5 0 0 0 2.9-.7Z"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinejoin="round"
            />
            <circle cx="13.2" cy="5.2" r=".9" fill="currentColor" />
          </svg>
          <span>
            <b className="font-semibold text-ink">{keys.title}</b>{" "}
            {keys.body(
              keys.lessons(keyRush.lessons),
              keys.total(keyRush.ofTotal),
              formatMoment(keyRush.to, locale, t.admin.time),
            )}
          </span>
        </div>
      )}

      {activity.length > 0 && (
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-t border-line">
              {[words.device, words.when, words.result].map((heading) => (
                <th
                  key={heading}
                  scope="col"
                  className="px-5 py-2.5 text-start text-[13px] font-medium text-muted"
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {activity.map((row) => (
              <tr key={row.id} className="border-t border-line">
                {/*
                  The device column is the one that gives way.
                  `max-w-0` on a cell of a `w-full` table means "take what is
                  left", which is what lets `truncate` work on it: without it
                  the three columns add up to more than a 320px phone and the
                  card, which clips rather than scrolls, cut the third one off.
                */}
                <td
                  dir="auto"
                  className="max-w-0 truncate px-5 py-3 text-start text-[14px] text-ink"
                  title={row.label}
                >
                  {row.label}
                </td>
                <td className="whitespace-nowrap px-5 py-3 text-[14px] text-muted">
                  {formatMoment(row.at, locale, t.admin.time)}
                </td>
                <td className="px-5 py-3">
                  <span
                    className={`inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-semibold ${
                      TONES[row.outcome]
                    }`}
                  >
                    {outcomeName(row.outcome, words)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
