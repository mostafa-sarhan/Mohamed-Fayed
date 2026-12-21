/**
 * The round chip above a one-line outcome — "Check your email", "Password
 * changed", "This link has expired".
 *
 * It is decoration, so it is `aria-hidden`: the heading underneath already
 * says what happened, and a screen reader announcing "image, envelope" before
 * it only gets in the way.
 */
export type StatusBadgeIcon = "mail" | "check" | "clock";

const PATHS: Record<StatusBadgeIcon, JSX.Element> = {
  mail: (
    <>
      <rect
        x="3"
        y="5.5"
        width="18"
        height="13"
        rx="2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="m4 7.5 8 6 8-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </>
  ),
  check: (
    <path
      d="m6 12.5 4 4 8-9"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M12 7.5V12l3 2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </>
  ),
};

export function StatusBadge({ icon }: { icon: StatusBadgeIcon }) {
  return (
    <div className="mb-6 grid h-14 w-14 place-items-center rounded-full bg-chip text-ink">
      <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true">
        {PATHS[icon]}
      </svg>
    </div>
  );
}
