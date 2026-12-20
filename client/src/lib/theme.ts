export type Theme = "light" | "dark";

/** Shared with the inline script in index.html — keep both in step. */
export const THEME_STORAGE_KEY = "theme";

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

export function getSystemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function getStoredTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isTheme(stored) ? stored : null;
  } catch {
    return null; // private mode, storage blocked
  }
}

/** What the document is showing right now; the inline script set it before paint. */
export function getTheme(): Theme {
  const attr = document.documentElement.dataset["theme"];
  return isTheme(attr) ? attr : getStoredTheme() ?? getSystemTheme();
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Writes the theme to <html> and remembers it. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset["theme"] = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    /* nothing we can do; the attribute is still set for this visit */
  }
}
