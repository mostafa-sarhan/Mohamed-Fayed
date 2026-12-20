import { useCallback, useMemo, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { prefersReducedMotion } from "../../lib/motion";
import { applyTheme, getTheme, type Theme } from "./theme";
import { ThemeContext, type ThemeContextValue } from "./useTheme";

type DocumentWithViewTransition = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

/**
 * Owns the theme. The inline script in index.html has already set data-theme
 * before first paint, so we start from whatever is on <html>.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => getTheme());

  const setTheme = useCallback((next: Theme) => {
    // flushSync so the whole swap — attribute and React tree — happens inside
    // the view transition, otherwise the toggle knob animates on its own.
    const swap = (): void => {
      flushSync(() => {
        applyTheme(next);
        setThemeState(next);
      });
    };

    const doc = document as DocumentWithViewTransition;
    if (doc.startViewTransition && !prefersReducedMotion()) {
      doc.startViewTransition(swap);
      return;
    }
    swap();
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme: () => setTheme(theme === "dark" ? "light" : "dark"),
    }),
    [theme, setTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
