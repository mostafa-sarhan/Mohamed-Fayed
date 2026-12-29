/**
 * The two password rules, shown as the checklist the design asks for and
 * said out loud as they change.
 *
 * The visual half is a tick and a colour, which is nothing at all to anyone
 * who cannot see them. Each line therefore carries "Met" or "Not met" in text
 * for a screen reader, and — the part that matters while someone is typing —
 * the list is a polite live region, so the moment a rule is satisfied is
 * announced instead of waiting to be discovered.
 *
 * Polite, and only two short lines, so it waits for a pause in typing rather
 * than interrupting every keystroke. The announcement fires when a rule flips,
 * not when the password changes: two sentences over the whole field, which is
 * the same information a sighted owner gets from the tick appearing.
 */
import { useI18n } from "../../i18n/useAdminI18n";

export function PasswordRules({
  id,
  longEnough,
  impersonal,
  minLength,
}: {
  id: string;
  longEnough: boolean;
  impersonal: boolean;
  minLength: number;
}) {
  const { t, locale } = useI18n();
  const words = t.admin.door.setup.password.rules;

  return (
    <ul
      id={id}
      aria-live="polite"
      aria-label={words.label}
      className="mt-2.5 flex list-none flex-col gap-1.5 p-0 text-[13px]"
    >
      <Rule met={longEnough}>{words.longEnough(new Intl.NumberFormat(locale).format(minLength))}</Rule>
      <Rule met={impersonal}>{words.impersonal}</Rule>
    </ul>
  );
}

/** One rule, with the tick the design shows once it is met. */
function Rule({ met, children }: { met: boolean; children: string }) {
  const { t } = useI18n();
  const words = t.admin.door.setup.password.rules;

  return (
    <li className={`flex items-center gap-2 ${met ? "text-ink" : "text-muted"}`}>
      <span
        aria-hidden="true"
        className={`grid h-4 w-4 flex-none place-items-center rounded-full border-[1.5px] ${
          met ? "border-ink bg-ink text-bg" : "border-field"
        }`}
      >
        <svg width="10" height="10" viewBox="0 0 12 12">
          <path
            d="m2.5 6.2 2.3 2.3 4.7-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      {/* Read before the rule, so the state arrives with it rather than after
          it: "Met: at least 12 characters". */}
      <span className="sr-only">{met ? words.met : words.notMet}</span>
      {children}
    </li>
  );
}
