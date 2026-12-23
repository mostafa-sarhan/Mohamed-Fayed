import type { Config } from "tailwindcss";

/**
 * Colours resolve to the CSS variables in styles/tokens.css, so dark mode is
 * one attribute on <html> and there are no `dark:` variants anywhere.
 */
const config: Config = {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Phone layout below 900px, desktop from 900px up.
      screens: {
        /* The narrowest screens the site is walked at. Below this the phone
           buy bar has to give up some padding and a point of type. */
        xs: "360px",
        nav: "900px",
        /*
         * Where the students table has room for all six of its columns, with
         * the design's own cell padding. Below here the sidebar leaves too
         * little for six columns of dates and counts, and the page would
         * slide sideways under its heading. Measured, not guessed: six
         * columns need about 875px of table and this leaves about 890.
         */
        wide: "1160px",
      },
      colors: {
        bg: "var(--bg)",
        surface: "var(--surface)",
        ink: "var(--ink)",
        muted: "var(--muted)",
        line: "var(--line)",
        "rule-strong": "var(--rule-strong)",
        // Reserved for input and control borders; the form components use it.
        control: "var(--control)",
        chip: "var(--chip)",
        // Form fields: resting input border, focus ring, and error text with
        // the tint its banner sits on.
        field: "var(--field)",
        shimmer: "var(--shimmer)",
        ring: "var(--ring)",
        danger: "var(--danger)",
        "danger-bg": "var(--danger-bg)",
        accent: "var(--accent)",
        "accent-2": "var(--accent-2)",
        "on-accent": "var(--on-accent)",
        // Translucent wash on top of the accent (the button's arrow circle).
        "accent-soft": "var(--accent-soft)",
        // Green set as text on the page itself, where the accent would be too
        // dark to read: the mega menu's "See the full curriculum", and the
        // struck-through old price.
        "green-text": "var(--green-text)",
        scrim: "var(--scrim)",
        // The dashboard's own: the ground behind its panel, the tint inside a
        // card, the "On" pair, and the veil behind a dialog or the drawer.
        canvas: "var(--canvas)",
        soft: "var(--soft)",
        ok: "var(--ok)",
        "ok-bg": "var(--ok-bg)",
        warn: "var(--warn)",
        "warn-bg": "var(--warn-bg)",
        overlay: "var(--overlay)",
      },
      fontFamily: {
        sans: "var(--font-sans)",
      },
      transitionTimingFunction: {
        out: "var(--ease-out)",
        inout: "var(--ease-inout)",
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
        // A highlight crossing a loading placeholder, left to right.
        shimmer: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(100%)" },
        },
      },
      animation: {
        rise: "rise .6s cubic-bezier(.22,1,.36,1) both",
        "spin-ring": "spin-ring .9s linear infinite",
        "pulse-soft": "pulse-soft 2.4s ease-in-out infinite",
        // Slow enough to read as "working", not as something blinking.
        shimmer: "shimmer 1.8s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
