import type { Config } from "tailwindcss";

/**
 * Every colour resolves to a CSS variable from styles/tokens.css, so switching
 * data-theme on <html> re-colours the whole app. No `dark:` variants anywhere.
 */
const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Phone layout below 900px, desktop from 900px up.
      screens: {
        nav: "900px",
      },
      // One set of colour tokens, all resolving to CSS variables in
      // styles/tokens.css. Switching data-theme on <html> re-colours the app.
      colors: {
        bg: "var(--bg)",
        surface: "var(--surface)",
        ink: "var(--ink)",
        muted: "var(--muted)",
        line: "var(--line)",
        "rule-strong": "var(--rule-strong)",
        control: "var(--control)",
        chip: "var(--chip)",
        frame: "var(--frame)",
        green: "var(--green)",
        "green-2": "var(--green-2)",
        "on-green": "var(--on-green)",
        positive: "var(--positive)",
        danger: "var(--danger)",
        pending: "var(--pending)",
        inverse: "var(--inverse)",
        "on-inverse": "var(--on-inverse)",
        "on-inverse-muted": "var(--on-inverse-muted)",
        "rule-inverse": "var(--rule-inverse)",
        shadow: "var(--shadow)",
        scrim: "var(--scrim)",
        focus: "var(--focus)",
      },
      fontFamily: {
        sans: "var(--font-sans)",
        mono: "var(--font-mono)",
      },
      // Namespaced so Tailwind's own numeric scale (p-4, gap-6) stays untouched:
      // use p-space-5, gap-space-8 when you want a design-system step.
      spacing: {
        "space-1": "var(--space-1)",
        "space-2": "var(--space-2)",
        "space-3": "var(--space-3)",
        "space-4": "var(--space-4)",
        "space-5": "var(--space-5)",
        "space-6": "var(--space-6)",
        "space-7": "var(--space-7)",
        "space-8": "var(--space-8)",
        "space-9": "var(--space-9)",
        "space-10": "var(--space-10)",
      },
      borderRadius: {
        none: "var(--radius-none)",
        glass: "var(--radius-glass)",
      },
      minHeight: {
        target: "var(--target-min)",
        button: "var(--button-h)",
      },
      height: {
        header: "var(--header-h)",
      },
      maxWidth: {
        page: "var(--max-width)",
        measure: "var(--measure)",
      },
      transitionDuration: {
        fast: "var(--dur-fast)",
        base: "var(--dur-base)",
        theme: "var(--dur-theme)",
        open: "var(--dur-open)",
      },
      keyframes: {
        rise: {
          from: { opacity: "0", transform: "translateY(12px)" },
          to: { opacity: "1", transform: "none" },
        },
        "spin-ring": {
          to: { transform: "rotate(1turn)" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.35" },
        },
      },
      animation: {
        rise: "rise .6s cubic-bezier(.22,1,.36,1) both",
        "spin-ring": "spin-ring .9s linear infinite",
        "pulse-soft": "pulse-soft 2.4s ease-in-out infinite",
      },
      transitionTimingFunction: {
        out: "var(--ease-out)",
        inout: "var(--ease-inout)",
        rise: "var(--ease-rise)",
        fade: "var(--ease-fade)",
      },
    },
  },
  plugins: [],
};

export default config;
