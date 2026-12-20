# Client

React 18, TypeScript, Vite, Tailwind CSS and React Router.

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm run lint
npm run build      # -> dist/
npm run preview    # serves dist/ on http://localhost:4173
```

Both servers use `strictPort`, so they fail rather than move to another port. If
`npm run dev` reports that 5173 is in use, an older dev server is still running
with the environment it started with — stop that one instead of opening the new
port.

In development `/api` is proxied to the server on port 4000, so cookies stay
first-party.

## Coming-soon switch

One flag decides whether visitors see the site or the holding page.

**To look at it without changing anything:** run `npm run dev` and open
http://localhost:5173/coming-soon. That route exists only in development and is
dropped from production builds.

**To turn it on for every route locally:**

1. Open `client/.env` (copy `client/.env.example` if it does not exist).
2. Set `VITE_COMING_SOON=true` for the holding page, or `false` for the site.
3. Stop the dev server and start it again — `Ctrl+C`, then `npm run dev`.

Step 3 is not optional: Vite replaces `import.meta.env.VITE_COMING_SOON` with
its value when it starts, so a running server keeps serving the old one. The
value is trimmed and case-insensitive, so `true`, `TRUE` and ` true ` all work;
anything else, including an empty or missing value, serves the site.

The flag is read in exactly one place, `src/config/env.ts`, and nothing else
touches `import.meta.env`.

| Variable | Meaning |
| --- | --- |
| `VITE_COMING_SOON` | `true` replaces every route with the holding page. Anything else (or missing) serves the site. |

While it is on, the page sets the document title to "Mohamed Fayed — Coming
soon" and adds `<meta name="robots" content="noindex">`, so the placeholder is
not indexed.

## Deploying to Vercel

| Setting | Value |
| --- | --- |
| Root directory | `client` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment variable | `VITE_COMING_SOON` = `true` while the site is a placeholder, `false` after launch |

Change it under **Settings → Environment Variables**, then **redeploy**: the
value is baked into the bundle at build time, so saving it alone changes
nothing.

`vercel.json` rewrites every path to `/index.html`, so client-side routes resolve
on a hard refresh.

## Icons

`public/` holds `favicon.svg` (the master, the green circle with the F),
`favicon.ico` (16/32/48), `icon-192.png`, `icon-512.png`,
`apple-touch-icon.png` (180×180 on a full green square, because iOS rounds the
corners itself) and `site.webmanifest`. They are generated from
`designs/Navbar&Footer/favicon.svg`; regenerate them with a one-off script
rather than adding image tooling to this package.

## Structure

```
client/
├── public/            favicon set, web manifest, Instrument Sans
└── src/
    ├── styles/        tokens.css (design tokens), globals.css (base styles)
    ├── components/
    │   └── layout/    Navbar, Footer, ThemeToggle, SiteLayout, nav-links
    ├── config/        env.ts (environment flags)
    ├── features/
    │   └── theme/     ThemeProvider, useTheme, theme.ts (storage and <html>)
    ├── lib/           motion.ts (prefers-reduced-motion)
    ├── pages/         HomePage, ComingSoon
    ├── router.tsx     routes, including the coming-soon switch
    └── main.tsx       entry point
```

## Colours

`src/styles/tokens.css` is the source of truth. Tailwind's colour keys point at
those CSS variables, so light and dark are one `data-theme` attribute on
`<html>` and there are no `dark:` classes anywhere.

The light theme is **pure white** (`--bg: #ffffff`). The static handoff files in
`designs/` still show the original cream background (`#f3f1eb`); where they
disagree with `tokens.css`, `tokens.css` wins. Everything else in those files —
structure, sizes, spacing, behaviour — is still the reference.
