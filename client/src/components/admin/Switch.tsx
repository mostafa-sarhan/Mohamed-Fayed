import { Spinner } from "../auth/Spinner";

/**
 * A switch that shows what the server holds, not what was clicked.
 *
 * Three rules, and each one exists because of a way this goes wrong:
 *
 * It shows the **saved** value. An optimistic switch that flips at the click
 * and then fails has told the owner their lesson is published when it is not,
 * which is the one lie this control must never tell.
 *
 * It is **disabled while saving**, so a second click cannot start a second
 * request that answers in the other order.
 *
 * It **goes back** when saving fails — which, because it never moved in the
 * first place, means it simply stays where it was while the page says why.
 */
export function Switch({
  checked,
  saving,
  disabled = false,
  label,
  describedBy,
  onChange,
}: {
  checked: boolean;
  saving: boolean;
  disabled?: boolean;
  /** Its accessible name. Visible text beside it goes in `label` too. */
  label: string;
  describedBy?: string | undefined;
  onChange: (next: boolean) => void;
}) {
  return (
    <span className="relative flex flex-none items-center">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        aria-describedby={describedBy}
        aria-busy={saving || undefined}
        disabled={saving || disabled}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-10 flex-none cursor-pointer rounded-full border-0 p-0 transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed ${
          checked ? "bg-ink" : "bg-line"
        } ${saving ? "opacity-60" : disabled ? "opacity-40" : ""}`}
      >
        <span
          aria-hidden="true"
          // `inset-inline-start` and an RTL-aware nudge, so the knob slides
          // towards the end of the track whichever way the page runs.
          className={`absolute start-[3px] top-[3px] h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] transition-transform duration-[250ms] ${
            checked ? "translate-x-4 rtl:-translate-x-4" : ""
          }`}
        />
      </button>

      {/* Over the switch rather than beside it, so a row does not jump wider
          the moment something is being saved. */}
      {saving ? (
        <span className="pointer-events-none absolute -end-5 grid place-items-center">
          <Spinner className="h-3.5 w-3.5" />
        </span>
      ) : null}
    </span>
  );
}
