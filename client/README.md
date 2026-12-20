# Client

React 18, TypeScript, Vite, Tailwind CSS and React Router.

```bash
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm run lint
npm run build      # -> dist/
npm run preview    # serves dist/
```

In development `/api` is proxied to the server on port 4000, so cookies stay
first-party. `/design` is a style guide for the design system; it exists only in
development builds.

## Environment

Copy `.env.example` to `.env`. Both variables are read at **build** time, so a
production build has to be repeated after changing them.

| Variable | Meaning |
| --- | --- |
| `VITE_API_BASE_URL` | API origin in production. Empty in development. |
| `VITE_COMING_SOON` | `true` replaces every route with the holding page. Anything else (or missing) serves the normal site. |

With `VITE_COMING_SOON=true` the holding page sets the document title to
"Mohamed Fayed — Coming soon" and adds `<meta name="robots" content="noindex">`,
so the placeholder is not indexed.

## Deploying to Vercel

| Setting | Value |
| --- | --- |
| Root directory | `client` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Environment variable | `VITE_COMING_SOON=true` while the site is a placeholder |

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
    ├── styles/        tokens.css (design tokens), globals.css (type, components)
    ├── components/
    │   ├── layout/    Navbar, Footer, ThemeToggle, SiteLayout, nav-links
    │   └── ui/        Button, TextLink, Accordion, Field, StatusBadge
    ├── features/
    │   └── theme/     ThemeProvider and useTheme
    ├── lib/           theme.ts (light/dark), api.ts (typed fetch wrapper)
    ├── pages/         HomePage, ComingSoon, DesignPage
    ├── router.tsx     routes, including the coming-soon switch
    └── main.tsx       entry point
```
