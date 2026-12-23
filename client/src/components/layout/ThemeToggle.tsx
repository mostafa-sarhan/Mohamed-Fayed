import { useTheme } from "../../features/theme/useTheme";

const SunIcon = (
  <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="10" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <path
      d="M10 1.75v2.5M10 15.75v2.5M1.75 10h2.5M15.75 10h2.5M4.2 4.2l1.75 1.75M14.05 14.05l1.75 1.75M4.2 15.8l1.75-1.75M14.05 5.95l1.75-1.75"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
  </svg>
);

const MoonIcon = (
  <svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true">
    <path
      d="M16.25 12.6A7 7 0 0 1 7.4 3.75a7 7 0 1 0 8.85 8.85z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * The sliding sun/moon switch: 76×40 pill, 32px knob that travels 36px.
 *
 * The dashboard's, and the sign-in pages' — unchanged, down to the pixel.
 * The navbar and footer use SiteThemeToggle, which the approved design draws
 * as a plain icon button; this one stays where it already was.
 *
 * `label` exists only so the public pages can name it in the language being
 * read. The dashboard is English and passes nothing.
 */
export function ThemeToggle({
  className,
  label = "Dark theme",
}: {
  className?: string;
  label?: string;
}) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={label}
      onClick={toggleTheme}
      className={[
        // 44px on a phone, where it is tapped; the design's 40px from 900px up.
        "relative flex h-11 w-[76px] shrink-0 cursor-pointer items-center rounded-full border-0 bg-chip px-1 nav:h-10",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <span
        aria-hidden="true"
        className={[
          "absolute left-1 top-1 h-8 w-8 rounded-full bg-surface",
          "shadow-[0_1px_4px_var(--shadow)]",
          "transition-transform duration-[350ms] ease-inout",
          isDark ? "translate-x-9" : "translate-x-0",
        ].join(" ")}
      />
      <span
        className={`relative grid w-[34px] place-items-center transition-colors duration-300 ${
          isDark ? "text-muted" : "text-ink"
        }`}
      >
        {SunIcon}
      </span>
      <span
        className={`relative grid w-[34px] place-items-center transition-colors duration-300 ${
          isDark ? "text-ink" : "text-muted"
        }`}
      >
        {MoonIcon}
      </span>
    </button>
  );
}
