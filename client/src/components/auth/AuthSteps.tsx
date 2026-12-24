import { useI18n } from "../../i18n/useI18n";

/** The three stops between making an account and watching the course. */
export type AuthStep = "account" | "payment" | "course";

const ORDER: AuthStep[] = ["account", "payment", "course"];

/**
 * Three rules across the top of sign-up and confirm, with the one you are on
 * in ink and the rest in grey.
 *
 * An ordered list, because it is one: a screen reader is told these are three
 * steps in a sequence and which of them is current, rather than three words.
 * `aria-current="step"` is the whole of that — the colour is for the eye and
 * says nothing on its own.
 *
 * Only on the two screens the design puts it on. It is a promise about what
 * comes next, and a promise is out of place on the sign-in form, where
 * somebody already has an account and is going back to something.
 */
export function AuthSteps({ current }: { current: AuthStep }) {
  const { t } = useI18n();
  const reached = ORDER.indexOf(current);

  return (
    <ol aria-label={t.auth.steps.label} className="mb-[22px] flex gap-2 text-[15px] font-medium">
      {ORDER.map((step, index) => {
        const isCurrent = step === current;
        const isDone = index < reached;

        return (
          <li
            key={step}
            {...(isCurrent ? { "aria-current": "step" as const } : {})}
            className={`flex-1 border-t-[3px] pt-2.5 ${
              isCurrent
                ? "border-green-text text-ink"
                : isDone
                  ? "border-green-text text-muted"
                  : "border-line text-muted"
            }`}
          >
            {t.auth.steps[step]}
          </li>
        );
      })}
    </ol>
  );
}
