export type Theme = "light" | "dark";

/** Shared with the inline script in index.html — keep both in step. */
const STORAGE_KEY = "theme";

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark";
}

function storedTheme(): Theme | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isTheme(stored) ? stored : null;
  } catch {
    return null; // private mode, storage blocked
  }
}

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** What the document is showing right now; the inline script set it before paint. */
export function getTheme(): Theme {
  const attr = document.documentElement.dataset["theme"];
  return isTheme(attr) ? attr : (storedTheme() ?? systemTheme());
}

/** Writes the theme to <html> and remembers it. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset["theme"] = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* nothing we can do; the attribute is still set for this visit */
  }
}
