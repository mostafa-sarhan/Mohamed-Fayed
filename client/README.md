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

`VITE_COMING_SOON` decides whether visitors get the site or the holding page.
The default differs by environment, on purpose:

| Build | Variable | Result |
| --- | --- | --- |
| Production (`npm run build`, Vercel) | not set | **holding page** |
| Production | `false` | the site |
| Production | `true`, or anything else | holding page |
| Development (`npm run dev`) | not set | **the site** |
| Development | `true` | holding page |

A production deploy with nothing configured shows the holding page, so an
unfinished site is never exposed by forgetting a variable. Launching is the
explicit act.

Values are trimmed and case-insensitive: `FALSE`, ` false ` and `false` all
launch the site.

**To preview the holding page in development:** run `npm run dev` and open
http://localhost:5173/coming-soon. That route exists only in development and is
dropped from production builds.

**To turn it on for every route locally:** set `VITE_COMING_SOON=true` in
`client/.env`, then stop the dev server and start it again (`Ctrl+C`,
`npm run dev`). Vite inlines the value at startup, so a running server keeps
serving the old one. If startup says port 5173 is in use, an older dev server
is still running — stop that one rather than using the port it moved to.

The flag is read in exactly one place, `src/config/env.ts`; the rule that
decides it lives in `comingSoon()` in `vite.config.ts`.

While the holding page is on, it sets the document title to "Mohamed Fayed —
Coming soon" and adds `<meta name="robots" content="noindex">`, so the
placeholder is not indexed.

## Deploying to Vercel

| Setting | Value |
| --- | --- |
| Root directory | `client` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment variable | `VITE_COMING_SOON` — leave unset while the site is a placeholder |

**To launch: set `VITE_COMING_SOON=false` in Vercel → Settings → Environment
Variables (Production), then Redeploy.** The value is baked into the bundle at
build time, so saving the variable alone changes nothing — the redeploy is what
applies it.

`vercel.json` lives in `client/`, which is the project's root directory in
Vercel, and rewrites every path to `/index.html` so client-side routes resolve
on a hard refresh.

## Icons

`public/` holds `favicon.svg` (the master, a black circle with a white M),
`favicon.ico` (16/32/48), `icon-192.png`, `icon-512.png`,
`apple-touch-icon.png` (180×180 on a full `#111110` square, because iOS rounds
the corners itself) and `site.webmanifest`. They are generated from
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
