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
Vercel, and rewrites paths to the built HTML so client-side routes resolve on a
hard refresh. The rules are read in order and the first match wins:

| Source | Destination |
| --- | --- |
| `/en` | `/en.html` |
| `/en/:path*` | `/en.html` |
| `/(.*)` | `/index.html` |

**The two `/en` rules are what send the English pages to the English file.**
Everything else — `/`, `/ar`, `/ar/privacy`, `/admin` — falls through to the
last rule and gets `index.html`, which carries the Arabic head. Rewrites run
after the filesystem check, so `/share-en.jpg`, `/robots.txt` and
`/sitemap.xml` are still served as the files they are.

Add `VITE_SITE_URL` to the Vercel environment variables (Production) alongside
`VITE_COMING_SOON`: the build stops without it. See below.

## Link previews

The apps that draw a preview when somebody pastes a link — WhatsApp, Telegram,
Slack, X — fetch the address and read the HTML. **None of them runs
JavaScript**, so a tag React adds after mounting is a tag they never see.

The site is one page, so the build writes two:

| File | Served for | Head |
| --- | --- | --- |
| `dist/index.html` | everything else | Arabic |
| `dist/en.html` | `/en` and everything under it | English |

`en.html` is the built `index.html` with one block of head swapped — same
markup, same bundle, same asset hashes — so the two cannot drift anywhere but
in the head. The copy, the tags and the swap are in `scripts/share-head.ts`; the
Vite plugin that applies them, writes `en.html` and emits `robots.txt` and
`sitemap.xml` is `shareTags()` in `vite.config.ts`. No new package: it is a
string swap on a file the build already wrote.

`src/lib/use-meta-description.ts` **changes** those tags for a page that wants
its own description and puts the built values back on the way out, rather than
adding a second tag of each.

### `VITE_SITE_URL`

Every address in those tags has to be complete, so the build needs to know what
the site's address is. One setting, read in one place:

| Build | Result |
| --- | --- |
| `npm run build`, not set | **stops**, naming the setting |
| `npm run build`, set | the full head, `robots.txt` and `sitemap.xml` |
| `npm run dev` | the words, without the tags that would name a host |

Only `localhost` and `127.0.0.1` may be plain `http`; any other address must be
`https`. The value is the site's root — scheme and host, nothing after it.

Locally it is already in `client/.env` as `http://localhost:4173`, which is
where `npm run preview` serves `dist/`.

The sitemap holds the home page, the course page and the three policies, in
both languages. The course page's route arrives on another branch; its address
is in the sitemap already, so that day needs no second edit here.

## Icons

The icon is the approved round portrait. `public/` holds `favicon.ico`
(16/32/48 inside it), `favicon-48.png`, `apple-touch-icon.png` (180×180, drawn
to its own corners because phones round them), `icon-192.png` and
`icon-512.png` for the manifest, and `site.webmanifest` — the site's cream for
both its colours, and its name in Arabic. The dashboard uses the same icon.

**There is no `favicon.svg`.** A browser prefers an SVG icon wherever one is
offered, so leaving the old one in place would have shown the old mark whatever
else was linked.

`public/share-ar.jpg` and `public/share-en.jpg` are the 1200×630 link
previews, one per language.

All of these are finished artwork, not generated here: they come from the
approved handoff and are replaced as files.

## Structure

```
client/
├── scripts/           share-head.ts (the head a link preview reads)
├── public/            icon set, link previews, web manifest, Instrument Sans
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
