export type Theme = "light" | "dark";

/** Shared with the inline script in index.html — keep both in step. */
const STORAGE_KEY = "theme";

/** The browser chrome colour for each theme, mirrored into <meta name="theme-color">. */
const THEME_COLOUR: Record<Theme, string> = {
  light: "#FFFFFF",
  dark: "#111110",
};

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

/**
 * What the document is showing right now. The inline script set data-theme
 * before first paint, so that attribute is the answer on a normal load.
 *
 * The default is light. prefers-color-scheme is deliberately not consulted:
 * the site opens light unless the visitor has chosen dark with the toggle.
 */
export function getTheme(): Theme {
  const attr = document.documentElement.dataset["theme"];
  if (isTheme(attr)) return attr;
  return storedTheme() ?? "light";
}

/** Writes the theme to <html>, remembers it, and updates the browser chrome. */
export function applyTheme(theme: Theme): void {
  document.documentElement.dataset["theme"] = theme;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLOUR[theme]);

  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* nothing we can do; the attribute is still set for this visit */
  }
}
