import { useTheme } from "../../features/theme/useTheme";
import { useI18n } from "../../i18n/useI18n";
import { MoonIcon, SunIcon } from "./nav-icons";

/**
 * The theme switch in the navbar and the footer: a 44px icon button, as the
 * approved design draws it.
 *
 * Separate from ThemeToggle, which is the sliding pill the dashboard and the
 * sign-in pages already use and keep. The dashboard is meant to look exactly
 * as it did, so the new design's switch is a new component rather than a
 * change to the old one.
 *
 * `role="switch"` with `aria-checked` rather than a plain button, because it
 * has a state and the state is what matters — "Dark theme, off" is the useful
 * thing to hear, not "Dark theme, button".
 */
export function SiteThemeToggle({
  className = "h-11 w-11 rounded-[10px] bg-transparent hover:bg-chip",
}: {
  className?: string;
}) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useI18n();
  const isDark = theme === "dark";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={t.common.darkTheme}
      onClick={toggleTheme}
      /**
       * No background and no size of its own beyond the 44px default: both
       * are the caller's, because two of the three places this appears give
       * it a filled chip and one does not. Setting `bg-transparent` here and
       * letting `className` override it only works while Tailwind happens to
       * emit the two colours in the right order, which is not something to
       * rely on.
       */
      className={`grid shrink-0 cursor-pointer place-items-center border-0 text-ink transition-colors duration-200 motion-reduce:transition-none ${className}`}
    >
      {isDark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
