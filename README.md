# Course platform

An online course platform for a single instructor. The owner uploads recorded
video lessons with optional files; students pay, then watch.

## Where it is

| Part | State |
| --- | --- |
| Design system and site chrome | navbar, footer, theme switch, holding page |
| Student screens | sign-up, sign-in, Google, email confirmation, password reset, the device limit |
| Owner screens | first-run setup, two-step sign-in, the dashboard frame, the Account page and the Students section |
| Dashboard sections | every section has a route and a page in the frame; Account and Students are built, the rest are placeholders |
| Express API | auth: sign-up, sign-in, Google, sessions, devices, email confirmation, password reset; admin: setup, two-step sign-in, account, devices |
| Database | full schema and migration, seeded |
| Payments, video, the sections themselves | not started |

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
it, and carries a `noindex` tag. `/admin` is the dashboard's Overview, with
the sections beside it; Students is the first of them that is built.

**`client/.env`**

| Variable | Notes |
| --- | --- |
| `VITE_COMING_SOON` | see below. Inlined at build time, so restart after a change |

## The owner's dashboard

Everything under `/admin` is one lazily-loaded chunk, so a student never
downloads it. Inside it there are two layouts:

- **`AdminLayout`** is the door — a single column on an empty page, for
  `/admin/setup` and `/admin/login`, and for the "can't reach the server"
  screen.
- **`DashboardLayout`** is the room behind it: a sidebar beside a rounded
  panel from 900px up, and a top bar with a drawer below that. Every page
  under it is a nested route sharing one `<Outlet />`, so moving between
  sections swaps the page and leaves the frame standing.

`client/src/features/admin/dashboard-nav.tsx` is the single list of sections.
The sidebar, the drawer, the top-bar title and the browser tab all read it, so
**a new section is one entry there and one `<Route>` in `AdminApp`**. Each
section has a real address that can be bookmarked and reloaded; most are
placeholder pages that say what they will hold, one file each, so a later
stage replaces one file and touches nothing else.

Two sections are built.

`/admin/account` is the owner's own: their name and email, when the password
changed, changing it, making new recovery codes, moving to a new phone, and
where the account is signed in. Every action there asks for a code, and five
wrong codes lock the account for fifteen minutes and end the session — see
[server/docs/auth.md](server/docs/auth.md).

`/admin/students` is everyone else's — see below.

## Students

`/admin/students` lists every student account, and `/admin/students/:id` is
one of them. The filter, the search and the page number all live in the
address, so a view can be bookmarked, reloaded and shared, and so coming back
from a student lands on the list exactly as it was left.

A student has **one** access value, in this order: `suspended`, then
`enrolled` (an enrolment that has not been revoked), then `unpaid`. The
filters, the counts beside them, the rows and the student's own page all read
that one definition, in `students.service.ts`.

**Flagged** is separate, and overlaps all three: four or more different
devices in thirty days, counting the ones that were refused. "In thirty days"
means *used* in thirty days — a session's `lastSeenAt`, not when it was made —
so a phone signed in last year and opened this morning counts. It is a question
rather than a verdict — clearing cookies, a private window and a replaced
phone all look like a new device — so the page says the account "may be
shared" and leaves the judgement to the owner. The threshold is
`FLAGGED_MIN_DEVICES`, derived from `DEVICE_LIMIT`, and used everywhere.

What the owner can do, each in one transaction with the student's row locked:

| Action | What it does |
| --- | --- |
| Grant access | A paid InstaPay enrolment, or a free one with a note |
| Remove access | Revokes the enrolment; **the payment record is untouched**, and the student's page goes on showing what they paid, when access was given and when it was taken away |
| Suspend | Sets the reason and signs every session out, in the same transaction |
| Lift suspension | Lets them back in; does not overwrite the first reason |
| Reset devices | Signs them out everywhere and clears the seven-day wait |
| Sign out one device | Ends one session; neither uses nor clears the wait |

An InstaPay reference is compared in one folded form — NFKC, invisible
formatting characters removed, Arabic-Indic and Persian digits turned into
0-9, upper-cased, and everything that is not a letter or a digit dropped —
and stored as `instapay:<that form>` in `Payment.providerRef`, which is unique
across every provider. So `AB 12 CD`, `ab-12-cd` and the same reference typed
on an Arabic keyboard are one transfer, a reference pasted out of WhatsApp
with its direction marks still attached is accepted, and none of them can ever
collide with a card provider's own reference. The owner's own text is kept
beside it, because that is what they hold against their bank statement. Two clicks or
two tabs produce one payment and one enrolment: the second gets a 409 it can
read, not a duplicate.

Suspending, lifting, granting, revoking, resetting and **each export** write
an audit row saying who did it, to whom, and what. The export is UTF-8 with a
BOM, quoted to RFC 4180, with `=`, `+`, `-`, `@` and tab-leading cells
neutralised with a leading apostrophe — a space is not enough, because Excel
trims those back off in several of its import paths — so a spreadsheet cannot
be talked into running them. It is capped and streamed in batches rather than
built in memory, through `stream.pipeline`: a browser that goes away stops the
generator and its queries instead of leaving them waiting for a drain that can
never come, and a failure part-way breaks the download rather than ending it
as a short but perfectly valid file.

"Last active" is the newest `lastSeenAt` across a student's sessions, revoked
ones included, falling back to `lastLoginAt`. `User.lastLoginAt` alone only
moves at sign-in, which would show a student who watches the course daily as
last active the day they first signed in.

Amounts are typed in EGP and sent as whole piastres. `features/admin/money.ts`
parses `2500`, `2,500`, `2500.50` and Arabic-Indic digits by building the
integer as a string, so `2500.50` is exactly `250050` and never `250049.999…`.

### Sample data

```bash
cd server
npm run db:demo            # about 40 students covering every state
npm run db:demo -- --clear # removes only those
```

Their addresses all end in `@demo.invalid`. It refuses to run when
`NODE_ENV` is `production`, never touches an account that is not its own, and
sends no email.

## Database

Postgres through Prisma: 22 models covering users and access, the owner's
two-step sign-in, course content, payments and enrollments, the site content
the owner edits, and an audit log.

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

`prisma/schema.prisma` is the source of truth and the SQL under
`prisma/migrations/` is generated from it. Generated, not sacred: one
migration is hand-written, and the reason is worth knowing before you write
the next one.

`20261223110914_enrollment_granted_at_session_last_seen_index` adds
`Enrollment.grantedAt`. Prisma's version of it was
`ADD COLUMN ... NOT NULL DEFAULT CURRENT_TIMESTAMP`, which is correct SQL and
the wrong answer: it would have stamped every enrolment that already existed
with the moment of deployment, so the dashboard would report that every
student was given access on the day the column was added. The hand-written
version adds the column, backfills `grantedAt = createdAt`, and leaves the
default in place for new rows.

So: generate the migration, then read it before applying it. A default on a
new `NOT NULL` column is the usual place where the generated answer and the
true one part company.

`prisma.config.ts` holds the CLI configuration, including where the seed lives.

## The owner's account

One owner, and it is the account `OWNER_EMAIL` names: the role and the
address are both required, at sign-in and on every dashboard request. Moving
`OWNER_EMAIL` therefore locks the old account out immediately — and
`npm run admin:setup` refuses to run while that account still holds the role,
printing what it found. `npm run admin:setup -- --transfer` moves the
dashboard across and takes away everything the old account could sign in
with.

The owner is written to when a new device signs in, when a recovery code is
used, when the authenticator app moves, when the recovery codes are replaced,
and when somebody gets the password right and then fails five codes — that
last one at most once an hour. No message ever carries a code, a secret or a
recovery code.

Moving to a new phone signs every other dashboard session out, because the
old phone may be what was lost. A scanned-but-unconfirmed secret is good for
ten minutes. See [server/docs/auth.md](server/docs/auth.md) for the whole
door.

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
│   ├── docs/                 database.md, auth.md, testing.md
│   ├── prisma/
│   │   ├── schema.prisma     the source of truth for the database
│   │   └── migrations/       generated SQL; read before applying
│   ├── prisma.config.ts      Prisma CLI config: schema path, seed command
│   ├── tests/                one file per area, against a real database
│   └── src/
│       ├── config/           Zod-validated env, Prisma client
│       ├── db/seed.ts        idempotent seed
│       ├── lib/              tokens, cookies, email, argon2, TOTP, crypto
│       ├── middlewares/      guards, validation, rate limits, error handler
│       ├── modules/          one folder per feature
│       │   ├── admin/        the owner: setup, sign-in, account, devices
│       │   ├── auth/         students: register, sign in, devices, email
│       │   └── health/       routes → controller → service
│       ├── types/            Express request augmentation
│       ├── utils/            AppError
│       ├── routes.ts         mounts every module under /api
│       ├── app.ts            Express app: CORS, JSON, routes, error handling
│       └── server.ts         starts the server, handles shutdown
└── client/
    ├── public/               favicon set, web manifest, Instrument Sans
    ├── tests/                Vitest + Testing Library, jsdom
    └── src/
        ├── styles/           tokens.css (design tokens), globals.css (base)
        ├── components/
        │   ├── admin/        the dashboard's own parts: Dialog, CodeField…
        │   ├── auth/         fields, buttons and notes the forms share
        │   └── layout/       SiteLayout, AdminLayout, DashboardLayout
        ├── config/           env.ts (environment flags)
        ├── features/
        │   ├── admin/        the owner's session, nav list, error wording
        │   ├── auth/         the student's session and guards
        │   └── theme/        ThemeProvider, useTheme, theme.ts
        ├── lib/              http.ts (the shared client), clipboard, titles
        ├── pages/
        │   └── admin/        AdminApp and one file per dashboard page
        ├── router.tsx        routes; /admin/* is lazy and its own chunk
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
