# Course platform

An online course platform for a single instructor. The owner uploads recorded
video lessons with optional files; students pay, then watch.

## Where it is

| Part | State |
| --- | --- |
| Design system and site chrome | navbar, footer, theme switch, holding page |
| Student screens | sign-up, sign-in, Google, email confirmation, password reset, the device limit |
| Owner screens | first-run setup and two-step sign-in, behind a placeholder dashboard |
| Express API | auth: sign-up, sign-in, Google, sessions, devices, email confirmation, password reset, the owner's two-step dashboard sign-in |
| Database | full schema and migration, seeded |
| Payments, video, the dashboard itself | not started |

The public site is behind a coming-soon flag, and a production deploy shows the
holding page unless it is explicitly switched off. See
[Coming-soon switch](#coming-soon-switch).

## Running it

You need Node 22 or newer, npm and Docker.

```bash
# 1. Database
docker compose up -d                 # Postgres on localhost:5433

# 2. API
cd server
cp .env.example .env                 # then set OWNER_EMAIL
npm install
npm run prisma:migrate               # create the tables
npm run db:seed                      # site content, the course, the owner
npm run dev                          # http://localhost:4000

# 3. Client
cd ../client
cp .env.example .env
npm install
npm run dev                          # http://localhost:5173
```

`GET http://localhost:4000/api/health` answers `{ "ok": true, "db": true }` once
Postgres is up. In development the client calls `/api` on its own origin and
Vite proxies it to the server, so cookies stay first-party.

Both dev servers use `strictPort`: they fail rather than quietly move to another
port. If one reports its port is in use, an older server is still running with
the environment it started with — stop that one instead of using a new port.

## Environment

Every `.env` stays local; the `.env.example` files are committed and the server
refuses to start if anything is missing or malformed.

**`server/.env`**

| Variable | Notes |
| --- | --- |
| `NODE_ENV` | `development`, `test` or `production` |
| `PORT` | defaults to 4000 |
| `DATABASE_URL` | the default already matches `docker-compose.yml` |
| `CLIENT_ORIGIN` | the browser origin allowed to send credentialed requests |
| `OWNER_EMAIL` | the account the seed makes `OWNER`. Required, stored lowercase |
| `JWT_SECRET` | signs access tokens. At least 32 bytes |
| `TRUST_PROXY` | the number of proxies in front. Wrong in either direction breaks the rate limits |
| `GOOGLE_CLIENT_ID` | the same value as the client's `VITE_GOOGLE_CLIENT_ID` |
| `APP_NAME` | the brand line in the emails |
| `MAIL_TRANSPORT` | `smtp` to send, or `console` to print messages to the log in development |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | 465 with `true`, or 587 with `false`; any other pairing is refused at startup |
| `SMTP_USER` / `SMTP_PASS` | Gmail needs an App Password, not the account password |
| `MAIL_FROM` | an address, or `Name <address>` |
| `TOTP_ENC_KEY` | encrypts the owner's authenticator secret and keys the recovery-code hashes. 32 bytes, base64: `openssl rand -base64 32` |

To walk through the email flows without an SMTP account:

```bash
cd server
MAIL_TRANSPORT=console npm run dev   # prints each message's subject, recipient and link
```

### Setting up the owner

The dashboard account is made from the command line, never from a web form:

```bash
cd server
npm run admin:setup             # prints a one-time link, good for 30 minutes
npm run admin:setup -- --reset  # start again on an account already set up
```

Open the link, set a password, scan the QR code with an authenticator app, and
write down the ten recovery codes — they are shown once. After that the owner
signs in at `/admin/login` with the password and a six-digit code.

Every page under `/admin` is loaded on demand, so a student never downloads
it, and carries a `noindex` tag. `/admin` itself is a placeholder for now: the
owner's name, the word Dashboard and a way out.

**`client/.env`**

| Variable | Notes |
| --- | --- |
| `VITE_COMING_SOON` | see below. Inlined at build time, so restart after a change |

## Database

Postgres through Prisma: 19 models covering users and access, course content,
payments and enrollments, the site content the owner edits, and an audit log.

**[server/docs/database.md](server/docs/database.md) is the reference** — what
each model is for, and the rules behind them: money as `Int` piastres,
lowercase unique emails, ordering by a non-unique `position`, users suspended
rather than deleted, and the two fixed-id singleton rows.

```bash
cd server
npm run prisma:migrate     # create and apply a migration after a schema change
npm run prisma:generate    # regenerate the client
npm run db:seed            # idempotent; safe against a live database
npm run db:studio          # browse the data at http://localhost:5555
```

`prisma/schema.prisma` is the source of truth; the SQL under
`prisma/migrations/` is generated from it and is never edited by hand.
`prisma.config.ts` holds the CLI configuration, including where the seed lives.

## Coming-soon switch

`VITE_COMING_SOON` decides whether visitors get the site or the holding page,
and the default differs by environment on purpose:

| Build | Variable | Result |
| --- | --- | --- |
| Production (`npm run build`, Vercel) | not set | **holding page** |
| Production | `false` | the site |
| Development (`npm run dev`) | not set | **the site** |
| Development | `true` | holding page |

A production deploy with nothing configured shows the holding page, so an
unfinished site is never exposed by forgetting a variable: launching is the
explicit act. To preview the holding page in development, open
http://localhost:5173/coming-soon — that route exists only in development.

[client/README.md](client/README.md) has the rest, including how to launch on
Vercel.

## Checks

```bash
cd server && npm run typecheck && npm run lint && npm run build
cd client && npm run typecheck && npm run lint && npm run build
```

## Folder structure

```
course-platform/
├── docker-compose.yml        Postgres for local development, nothing else
├── designs/                  static HTML handoff files, reference only
├── server/
│   ├── docs/database.md      what every model is for
│   ├── prisma/
│   │   ├── schema.prisma     the source of truth for the database
│   │   └── migrations/       generated SQL, never edited by hand
│   ├── prisma.config.ts      Prisma CLI config: schema path, seed command
│   └── src/
│       ├── config/           Zod-validated env, Prisma client
│       ├── db/seed.ts        idempotent seed
│       ├── middlewares/      request validation, error handler, 404
│       ├── modules/          one folder per feature; health is the only one
│       │   └── health/       routes → controller → service
│       ├── utils/            AppError
│       ├── routes.ts         mounts every module under /api
│       ├── app.ts            Express app: CORS, JSON, routes, error handling
│       └── server.ts         starts the server, handles shutdown
└── client/
    ├── public/               favicon set, web manifest, Instrument Sans
    └── src/
        ├── styles/           tokens.css (design tokens), globals.css (base)
        ├── components/layout/ Navbar, Footer, ThemeToggle, SiteLayout
        ├── config/           env.ts (environment flags)
        ├── features/theme/   ThemeProvider, useTheme, theme.ts
        ├── lib/              motion.ts (prefers-reduced-motion)
        ├── pages/            HomePage, ComingSoon
        ├── router.tsx        routes, including the coming-soon switch
        └── main.tsx          entry point
```

## Conventions

### Server modules

Every feature is `modules/<name>/` with `<name>.routes.ts`, `.controller.ts`,
`.service.ts` and, once it takes input, `.schema.ts`.

- **routes** — the URLs, with `validate({ body, params, query })` in front of
  any handler that takes input.
- **controller** — reads the request, calls the service, sends the response.
  Never touches Prisma.
- **service** — business logic and Prisma. Never touches `req` or `res`.
- **schema** — Zod schemas for body, params and query.

Errors are thrown as `AppError(status, code, message)`. One error handler turns
every failure into `{ "error": { "code", "message" } }`; a Zod failure answers
422 and adds `issues`.

### Colours and theme

`client/src/styles/tokens.css` is the source of truth. `tailwind.config.ts`
maps every colour key to a CSS variable from that file, so light and dark are
one `data-theme` attribute on `<html>` and there are no `dark:` classes.

The accent is black (`--accent`), inverted to cream in dark mode so the primary
button stays visible either way, with `--on-accent` for its label and
`--accent-soft` for the wash inside it. The light background is pure white.

The static files in `designs/` are the reference for structure, sizes, spacing
and behaviour, but they still show the original cream background and a green
accent. Where they disagree with `tokens.css`, `tokens.css` wins.

Every animation stops under `prefers-reduced-motion`, tap targets are at least
44px, and focus is always visible.
