import type { ReactNode } from "react";

/**
 * The big green bar at the end of an auth form, with the arrow in a tile on
 * the end.
 *
 * Its own component rather than a variant of `SubmitButton`, which the
 * dashboard also uses: the dashboard is black on white and this is the site's
 * green, and one button answering to both would be a button with a theme
 * prop, which is how two designs end up half-applied to each other.
 *
 * The arrow is a direction, so it turns around in Arabic — and so does the
 * nudge it makes on hover. A flipped arrow sliding the way it points is the
 * only version of this that reads as one movement.
 */
export function AuthAction({
  pending,
  pendingLabel,
  children,
  type = "submit",
  disabled = false,
  onClick,
}: {
  pending: boolean;
  /** Announced while the request is in flight; the label itself does not change. */
  pendingLabel: string;
  children: ReactNode;
  type?: "submit" | "button";
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      // The attribute is what stops a second submit, rather than trusting
      // anybody not to press twice.
      disabled={pending || disabled}
      aria-busy={pending || undefined}
      {...(onClick ? { onClick } : {})}
      className="group mt-[18px] flex h-[60px] w-full cursor-pointer items-center justify-between gap-5 rounded-[14px] border-0 bg-accent pe-2 ps-[22px] text-[17px] font-semibold text-on-accent transition-[background-color,opacity] duration-200 hover:bg-accent-2 disabled:cursor-not-allowed disabled:opacity-60 nav:h-[64px] nav:ps-[26px] nav:text-[18px]"
    >
      <span>{children}</span>
      {/* The label stays put while a request is in flight; only the tile
          changes. A button whose words move under a thumb that is still on it
          is a button somebody presses twice. */}
      <span className="sr-only" aria-live="polite">
        {pending ? pendingLabel : ""}
      </span>

      <span className="grid h-11 w-11 flex-none place-items-center rounded-[9px] bg-on-accent text-accent nav:h-12 nav:w-12">
        {pending ? <Spinner /> : <Arrow />}
      </span>
    </button>
  );
}

function Arrow() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 20 20"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="transition-transform duration-300 ease-out group-hover:translate-x-[5px] motion-reduce:transition-none rtl:-scale-x-100 rtl:group-hover:-translate-x-[5px]"
    >
      <path d="M4 10h12M11.5 5.5 16 10l-4.5 4.5" />
    </svg>
  );
}

/** Stops turning under `prefers-reduced-motion`, like everything else. */
function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="h-[22px] w-[22px] animate-spin rounded-full border-[2.5px] border-current/25 border-t-current motion-reduce:animate-none"
    />
  );
}
