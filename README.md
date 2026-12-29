# Course platform

An online course platform for a single instructor. The owner uploads recorded
video lessons with optional files; students pay, then watch.

## Where it is

| Part | State |
| --- | --- |
| Design system and site chrome | navbar, footer, theme switch, holding page |
| Student screens | sign-up, sign-in, Google, email confirmation, password reset, the device limit, the home and content pages, joining and paying, the course and the lesson player |
| Owner screens | first-run setup, two-step sign-in, and the whole dashboard |
| Dashboard sections | all built: Overview, Students, Payments, Coupons, Course, Lessons, Home page, Settings, Account |
| Express API | `auth`, `admin`, `offer`, `webhooks`, `course`, `learn`, `video`, `site`, `health` |
| Database | full schema and migrations, seeded |
| Payments | card through XPay and InstaPay transfers: quotes, coupons, seats, holds, webhooks, settling, refunds and an hourly sweep |
| Video | upload, probe, encode to HLS, sealed storage, per-lesson key, the student player and the watermark |

The site is live and takes real money.

The public site is behind a coming-soon flag, and a production deploy shows the
holding page unless it is explicitly switched off. See
[Coming-soon switch](#coming-soon-switch).

## What has to be installed

Node 20 or later, Docker for the database, and **ffmpeg** for lesson video:

```bash
brew install ffmpeg              # macOS
sudo apt-get install ffmpeg      # Debian and Ubuntu
```

Everything but lesson video works without it. A server that cannot find
ffmpeg starts anyway, logs one line saying so, and answers
`503 VIDEO_TOOLS_MISSING` to a video upload until it is installed &mdash;
a missing encoder should not take a working course offline.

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
| `STORAGE_DIR` | where uploaded lesson files are written. Defaults to `server/storage`. Not served statically, ignored by git, and **the one thing a backup must include that `git clone` will not restore** &mdash; see [Backing up](#backing-up) |
| `VIDEO_ENC_KEY` | seals every lesson video's own key. 32 bytes, base64: `openssl rand -base64 32`. Required. Deliberately separate from `JWT_SECRET` and `TOTP_ENC_KEY`, so rotating one of those does not make every video unplayable |
| `FFMPEG_PATH` / `FFPROBE_PATH` | default to the names on `PATH`. The server starts without them and answers 503 to a video upload &mdash; see [Lesson video](#lesson-video) |
| `MAX_VIDEO_GB` | the largest video per lesson. Default 10, at most 200 |
| `KEEP_VIDEO_ORIGINALS` | `true` keeps the uploaded file after a successful encode. Default `false`; `true` roughly doubles the disk a course takes |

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
section has a real address that can be bookmarked and reloaded, and every one
of them is built.

The two below are the oldest and the most guarded. Of the rest, [The
course](#the-course), [Lesson files](#lesson-files), [Lesson
video](#lesson-video) and [Taking money](#taking-money) have sections of
their own further down; Overview, Coupons, Home page and Settings are built
and working but are not written up here.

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
that one definition, in `modules/admin/services/students/rules.ts`.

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

## The course

`/admin/course` is the whole course &mdash; its modules, its lessons and the
order they are in &mdash; and `/admin/course/lessons/:lessonId` is one lesson.

**One request reads it.** `GET /api/admin/course` answers with every module
and every lesson, including each lesson's file count, video status and
duration, in two queries whatever the course's size. Not two plus one per
lesson: the file counts come from a single grouped query rather than a
per-row `_count`, because this is read on every visit to the section.

**Order is written whole.** `PUT /api/admin/course/order` takes every module
id with its lesson ids. In one transaction, with the course row locked, it
checks that the ids are exactly the ones that exist and then writes positions
from zero. Missing, extra, repeated or foreign ids &mdash; or an order built
from a list that has since changed &mdash; all answer `409 COURSE_CHANGED` and
write nothing. Creating, moving and deleting take the same lock, so positions
never repeat.

The page shows a move at once and saves behind it. Only one save is ever in
flight: quick repeated nudges collapse into "send the current order next", so
four presses are two requests and the server is never told an order the owner
passed through. A failed save puts the list back to the last order the server
is known to hold, and says so.

**Moving things.** Dragging with a mouse, Move up and Move down everywhere,
and a `Module` select on the lesson page. The drag is the browser's own drag
and drop and no library: what a drag library would add on top of
`draggable` and four event handlers is a keyboard story and an announcement
story, and the Move buttons are both of those &mdash; and unlike dragging they
work on a phone, where the handle is hidden because HTML5 drag and drop has
no touch support at all. After a move the focus stays on the row that moved
and the new place is announced &mdash; on the button that was pressed, or on
the one beside it when the move was to an end and that button is now
disabled, since a disabled control cannot hold focus and the browser would
otherwise drop the keyboard back to the top of the page.

**Visibility has one rule**: a student sees a lesson when the lesson is
published *and* its video is `READY`. It is written twice over — as a
predicate in `lib/visibility.ts`, which the owner's course screen uses to
explain why a lesson is still hidden, and as a Prisma `where` in each of the
two outline services, which have to filter in the query rather than ask after
the fact. The three agree; if you change one, change all three. Publishing never fails for a missing video &mdash; the lesson page
explains why students cannot see it yet instead. Unpublishing the *course*
closes buying and hides it from new visitors; students who already have access
keep everything, and the dialog says so before the switch moves.

A new lesson starts hidden. See
[Migrations waiting to be applied](#migrations-waiting-to-be-applied).

### Lesson files

Allowed: pdf, zip, docx, xlsx, pptx, txt, csv, png, jpg, webp. At most 200 MB
each and 20 a lesson. SVG, HTML and anything executable are refused: an SVG is
a document that can carry script, and a browser shown one from this origin
runs it as this origin.

The extension is checked, and so is the content where the format has a
signature &mdash; a `.pdf` whose first bytes are `<html>` is refused. The
request body goes straight to disk: nothing is held in memory, and the bytes
are counted as they arrive rather than trusted from `Content-Length`, which a
chunked upload does not send at all. A file is written under a temporary name
and renamed into place, so a cancelled or failed upload leaves no file and no
row.

Files live under a random key in `STORAGE_DIR`, behind a small interface that
lesson video reuses. The name the owner uploaded lives only in the
database and never becomes part of a path. Downloads go only through the
guarded endpoint, as an attachment, with `nosniff` and a filename header in
both spellings so Arabic names survive.

Removing a file deletes the row first and the bytes after the transaction
commits. A file that will not delete is logged, not turned into an error: the
owner's action succeeded, and "we could not reclaim some disk space" is not
something to put in front of them.

Deleting a lesson takes its files and its students' progress with it. The
answer that opens the dialog says how many students have progress in it, so
the warning is on screen before the button is pressed rather than after.

## Lesson video

A lesson can have one video. The owner drops a file on the lesson page, it
uploads in 8 MB chunks that survive a dropped connection, a closed laptop and
a page reload, and the server re-encodes it into encrypted HLS at up to three
qualities. The owner can play the result back in the dashboard.

**[server/docs/video.md](server/docs/video.md) is the reference** &mdash;
installing ffmpeg, every setting, how the resumable upload decides offsets,
what the queue does on a restart, where the keys live, and roughly how much
disk an hour of video takes.

The three things worth knowing before touching any of it:

- **The server decides the offset**, always. A resumable upload where the
  client says how far it got is one that corrupts files.
- **The queue is the database** &mdash; one job at a time, claimed with a
  conditional update, kept alive by a heartbeat. A restart puts an
  interrupted encode back; nothing lives in memory that a crash would lose.
- **`STORAGE_DIR` and `VIDEO_ENC_KEY` are one backup.** See
  [Backing up](#backing-up); this is the part that fails silently.

Rough disk: about **5 GB per published hour** of 1080p material, and about
9 GB per hour while it is being encoded. Plan around the peak.

Student playback is built: a lesson's film is served only to somebody the
server has proved paid for it, segment by segment, with the decryption key
behind the same guard and the student's email drawn over the picture.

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

### Migrations waiting to be applied

`20261223132432_lesson_starts_hidden` changes the default of
`Lesson.isPublished` from `true` to `false`, so a lesson the owner has just
created is not already live. It changes **the default only**: rows that
already exist keep the value they have, because changing them would take
lessons that are on the site today off it, and a migration that quietly
unpublishes a course is not one anybody wants to run twice.

`20261223160000_lesson_video` adds what lesson video needs: three columns on
`Asset` (the sealed key, the poster and the list of renditions), and the
`VideoUpload` and `VideoJob` tables. Additive only &mdash; it adds columns
and tables and changes nothing that exists, so applying it to a live database
takes nothing away. It is hand-written, for the same reason the one above
is: read it before you apply it.

Apply both with:

```bash
cd server
npx prisma migrate deploy
```

## Backing up

Two things, and both are needed:

**The database** holds everything except the bytes of uploaded files &mdash;
accounts, enrolments, payments, the course, and the name and size of every
lesson file.

**`STORAGE_DIR`** holds those bytes. It is deliberately outside anything
served publicly and it is ignored by git, which means a fresh `git clone` and
a restored database will leave every download link pointing at a file that is
not there. Nothing in the application can notice this: the rows are intact and
the page looks right until somebody clicks.

```bash
# the database
docker compose exec db pg_dump -U course course_platform > backup.sql

# the files, which pg_dump knows nothing about
tar -czf storage.tar.gz -C server storage
```

Restore both or neither. A file that cannot be found is logged when it is
removed and is otherwise silent, so a half restore shows up as broken
downloads weeks later rather than as an error at the time.

**`VIDEO_ENC_KEY`** is the third thing, and it is the one that fails
quietly. Every lesson video is encrypted with a key of its own, and each of
those keys is stored sealed with `VIDEO_ENC_KEY`. Restore the database and
`STORAGE_DIR` without it and you have every byte of every video and no way to
decrypt any of them. Nothing reports it: the rows are intact, the dashboard
looks right, the segments are all there, and playback fails.

So: **the database, `STORAGE_DIR` and `VIDEO_ENC_KEY`, as one unit.** Keep
the key wherever your other secrets live, and make restoring it part of the
written procedure rather than something somebody remembers.

Abandoned temporary files are swept at startup, but only when they are over a
day old: an upload still arriving is a file nothing should delete, and 200 MB
on a slow connection takes minutes.

Unfinished **video** uploads are kept for seven days instead, in
`video-partials/` rather than `tmp/`. A day is right for an abandoned lesson
attachment and wrong for a 4 GB video somebody is coming back to on Monday.

An encode does its work in `video-work/`, on the same disk as the finished
videos so that publishing is a rename and the free-space check measures the
filesystem that is actually filled. Nothing in there outlives the run that
made it: it is cleared at startup, with no grace period, and it is the one
folder under `STORAGE_DIR` a backup can skip.

## Taking money

Two ways, and they are independent: **card**, through XPay's hosted checkout,
and **InstaPay**, which is a bank transfer the owner confirms by hand. Either
can be switched off in the dashboard, and the server obeys the switch as well
as the page — a page that stops drawing a button is a suggestion, the route
answering 503 is the rule.

With no XPay keys set, the card button is not drawn anywhere and the site
takes transfers only. That is a supported way to run, not a broken state.

### The one rule

**The course opens in exactly one place**, `server/src/lib/payments/settle.ts`,
and only after the server has proved the money itself. The webhook calls it,
the return page's check with XPay calls it, and the owner approving a transfer
calls it. Nothing else may turn a payment to PAID, and nothing else may be
taught to. It is one transaction, the row is locked, and calling it twice
changes nothing — which matters because XPay retries a delivery thirteen times
over three days and does not promise order.

No route anywhere accepts an amount. The price is worked out by the server
from the coupon code at the moment of charging, and the request schemas are
`.strict()`, so a browser that sends `payCents` gets a 422 rather than a
discount.

### Trying a card payment

XPay decides test from live by the **key**, not by the hostname. With a
`sk_test_` key every payment is a test payment and no money moves.

Their published test cards, as the documentation lists them. The card number
sets the bank and brand; the **expiry** sets the outcome, and CVV `100`
matches:

| Card | Bank | Currency |
| --- | --- | --- |
| `5123 4500 0000 0008` | National Bank of Egypt (Mastercard) | EGP |
| `4508 7500 1574 1019` | Banque Misr (Visa) | EGP |
| `5111 1111 1111 1118` | Credit Agricole Egypt (Mastercard) | EGP |
| `2223 0000 0000 0007` | International (Mastercard) | USD |

| Expiry | What happens |
| --- | --- |
| `01/39` | approved |
| `05/39` | declined |
| `01/27` | insufficient funds |
| `04/27` | expired card |
| `08/28` | timed out |

Two cards are refused by XPay before they reach a bank, whatever the expiry:
`4100 0000 0000 0019` (flagged as risky) and `4100 0000 0000 0027` (too many
attempts).

### Receiving webhooks on this machine

XPay cannot reach localhost, and **ships no CLI that can trigger or sign an
event** — their local-development page documents tunnels and nothing else. So
there are two honest ways to exercise the handler:

1. **Sign a body yourself.** `signBody` in
   `server/src/lib/payments/xpay/signature.ts` is the same function the
   verifier is tested against, so a body signed with it is indistinguishable
   from a real delivery. This is what the test suite does, and it needs no
   network at all.
2. **A tunnel**, if you want XPay itself to call in:
   `cloudflared tunnel --url http://localhost:4000` or `ngrok http 4000`, then
   add the public URL plus `/api/webhooks/xpay` as a **test-mode** endpoint in
   Developers → Webhooks and put its `whsec_` into `XPAY_WEBHOOK_SECRET`.
   Editing an endpoint's URL later does not change its secret.

Either way, nothing is lost if a delivery never arrives. The return page asks
XPay directly while a payment is pending, and an hourly sweep
(`server/src/lib/payments/sweep.ts`) does the same for attempts whose student
closed the tab. Both settle through the one function above.

### Going live

In order, and none of these is optional:

1. Put the site behind its real domain over https, and set `PUBLIC_SITE_URL`
   to it with no trailing slash. XPay writes this into each session, so a
   wrong value sends every paying student somewhere that is not the server.
2. Create a **live** webhook endpoint at `https://<domain>/api/webhooks/xpay`
   and copy its own `whsec_` into `XPAY_WEBHOOK_SECRET`. The live endpoint's
   secret is not the test one's.
3. Swap `XPAY_SECRET_KEY` for the `sk_live_` key. The server refuses to start
   with a test key in production, and with a live key anywhere else.
4. Check the dashboard switches for card and InstaPay are on, and that a
   WhatsApp number is set — without one the transfer button is not offered,
   because it would open nothing.
5. Take one real payment of your own and refund it from XPay's dashboard.
   That exercises the whole chain end to end: the session, the delivery, the
   receipt, and `charge.refunded` taking the access away again.
6. Watch Developers → Webhooks for a day. XPay disables an endpoint that has
   never once succeeded, and a disabled endpoint is silent.

Refunds are made in **XPay's** dashboard, not ours. A full refund arrives as
`charge.refunded`, sets the payment REFUNDED and takes the access away; the
launch place and the coupon use come back by themselves, because both are
counted from the payments rather than from a tally that could drift. A partial
refund leaves the access alone and is flagged for the owner.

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
cd server && npm run typecheck && npm run lint && npm test && npm run build
cd client && npm run typecheck && npm run lint && npm test && npm run build
```

The video processing tests need ffmpeg. Without it they skip, and say which
binary is missing as a test of their own, because a file reported as skipped
with no reason is a green run that proves nothing.

## Folder structure

```
course-platform/
├── docker-compose.yml        Postgres for local development, nothing else
├── designs/                  static HTML handoff files, reference only
├── server/
│   ├── docs/                 database.md, auth.md, testing.md, video.md
│   ├── prisma/
│   │   ├── schema.prisma     the source of truth for the database
│   │   └── migrations/       generated SQL; read before applying
│   ├── prisma.config.ts      Prisma CLI config: schema path, seed command
│   ├── storage/              uploaded lesson files; ignored by git, back it up
│   ├── tests/                one file per area, against a real database
│   └── src/
│       ├── config/           Zod-validated env, Prisma client
│       ├── db/seed.ts        idempotent seed
│       ├── lib/              grouped by what it serves, general helpers at the root
│       │   ├── auth/         tokens, cookies, argon2, TOTP, recovery codes, Google
│       │   ├── mail/         the mailer and the templates
│       │   ├── storage/      storage.ts, upload.ts, file-types.ts
│       │   ├── video/        ffmpeg and ffprobe, probing, video storage
│       │   └── …             audit.ts, after-response.ts, secret-box.ts,
│       │                     visibility.ts — no one group owns these
│       ├── middlewares/      guards, validation, rate limits, error handler
│       ├── modules/          one folder per feature, each the same shape
│       │   ├── admin/        the owner: setup, sign-in, account, students,
│       │   │                 course, video
│       │   │   ├── admin.routes.ts   mounts the groups below, and guards them
│       │   │   ├── routes/           one file per thing
│       │   │   ├── controllers/
│       │   │   ├── schemas/
│       │   │   └── services/         a file each, or a folder when it is large
│       │   ├── auth/         students: register, sign in, devices, email
│       │   │                 same shape; auth.routes.ts mounts the three
│       │   ├── health/       routes → controller → service
│       │   └── video/        the background work: worker, queue, transcode
│       ├── types/            Express request augmentation
│       ├── utils/            AppError
│       ├── routes.ts         mounts every module under /api
│       ├── app.ts            Express app: CORS, JSON, routes, error handling
│       └── server.ts         starts the server, handles shutdown
└── client/
    ├── scripts/              share-head.ts (the head a link preview reads)
    ├── public/               icon set, link previews, manifest, Instrument Sans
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

Every feature is `modules/<name>/`, grouped by kind rather than by thing, so
that the four files of one thing are four folders deep rather than four names
in one list:

```
modules/<name>/
├── <name>.routes.ts   mounts the groups below; the only file at the root
├── routes/            <thing>.routes.ts
├── controllers/       <thing>.controller.ts
├── schemas/           <thing>.schema.ts
└── services/          <thing>.service.ts, or <thing>/ when it is large
```

- **routes** — the URLs, with `validate({ body, params, query })` in front of
  any handler that takes input.
- **controller** — reads the request, calls the service, sends the response.
  Never touches Prisma.
- **service** — business logic and Prisma. Never touches `req` or `res`.
- **schema** — Zod schemas for body, params and query.

A service grows into a folder when one file stops being readable, at roughly
350 lines. The folder is split by what its parts *do* — `students/` has
`list.ts`, `detail.ts`, `access.ts`, `export.ts` and so on — with an
`index.ts` that exports **exactly** what is imported from outside. The files
inside import each other directly; nothing outside reaches past the index.
What more than one of them needs goes in a `rules.ts` beside them; a helper
only one of them uses stays in that file, next to the rule it enforces.

`modules/video/` is the exception and has no routes, controllers or schemas:
it is the background work — `worker.ts`, `queue.ts`, `transcode.ts` — which
nothing serves and no request reaches.

Errors are thrown as `AppError(status, code, message)`. One error handler turns
every failure into `{ "error": { "code", "message" } }`; a Zod failure answers
422 and adds `issues`.

### Where new code goes

| What you are adding | Where it goes |
| --- | --- |
| A route for something that exists | `modules/<name>/routes/<thing>.routes.ts`, and mount it in `<name>.routes.ts` if it is a new group |
| A new thing in an existing module | one file in each of `routes/`, `controllers/`, `schemas/`, `services/`, all named `<thing>.*` |
| A whole new feature | `modules/<new>/` in the shape above, mounted in `src/routes.ts` |
| Business logic | the service — never a controller, and never Prisma in a controller |
| A helper one service file uses | that file, next to the code that uses it |
| A helper two of a folder's files use | that folder's `rules.ts` |
| A helper two modules use | `lib/`: `lib/auth`, `lib/mail`, `lib/storage`, `lib/video`, or the root of `lib/` when no one group owns it |
| Something every request passes through | `middlewares/`, and `app.ts` decides the order |
| A new environment variable | `config/env.ts` (Zod, so it fails at startup) and `.env.example`, with what it is for |
| A background job | `modules/video/` is the pattern: a loop, a claim, a heartbeat |

Two rules hold the rest together. **No path aliases** — every import is
relative, so a file's imports say where it sits. And a service is imported
through its folder's `index.ts` or its own file, never through a path that
reaches inside somebody else's folder.

### Languages

The site is published in Arabic and English. **Arabic is the default** — the
course is taught in it — and a visitor with no remembered choice gets it;
the browser's own `Accept-Language` is deliberately not consulted. The
dashboard is English only, in one direction, whatever the site is set to.

The language is in the address, not in state: `/ar/login`, `/en/login`. That
is what makes the page someone opened, the page they bookmarked and the page
they came back to the same page in the same language, and it is what lets the
back button move between languages the way it moves between pages. The
segments themselves stay English in both — `/ar/login` is a page *in* Arabic,
not a page *named* in Arabic — so a link pasted into a support reply keeps
working whichever language the reader was in.

| File | What it holds |
| --- | --- |
| `src/i18n/lang.ts` | the two codes, the default, the direction and the Intl locale for each |
| `src/routes/paths.ts` | every address, once; both languages' routes are generated from it |
| `src/i18n/en/`, `src/i18n/ar/` | the dictionaries, one file per area (`nav`, `auth`, `account`, `devices`, `errors`, `common`) |
| `src/i18n/LanguageProvider.tsx` | sets `lang` and `dir` on `<html>` and hands the dictionary down |
| `src/i18n/useI18n.ts` | `const { t, lang, dir, locale } = useI18n()` |

Three rules. `tests/dictionaries.test.ts` enforces the first two outright and
checks the digits of the third:

1. **The English file first, and the Arabic one matches it.** Same keys, same
   shape, same function arities. A key in one and not the other is a test
   failure, not a missing string discovered by a reader.
2. **No text inside a component.** Every word a person reads comes from a
   dictionary, including `aria-label`s and the alt text. A component that
   needs a new word gets a new key, in both files.
3. **Numbers and dates go through `localeOf(lang)`**, never through
   `toLocaleString()` with no locale. Arabic asks for Latin digits explicitly
   (`ar-EG-u-nu-latn`): Egypt's default numbering for `ar` is Arabic-Indic,
   and the design uses Western digits throughout. A year is the exception and
   is printed plainly — a year takes no thousands separator in either
   language.

Arabic is not English with the words swapped. `dir="rtl"` flips the layout,
and anything that must *not* flip is handled on purpose: a play triangle, a
logo and a clock stay as they are, while an arrow that means "back" carries
`.flip-rtl`. An email address, a password, a one-time code and a phone number
are `direction: ltr` whatever the page is, because a string of Latin letters
laid out right to left comes apart — which is why anything positioned against
one of those fields is spelled physically (`right`), not logically (`end`):
the two resolve against different directions and disagree.

### Colours and themes

`client/src/styles/tokens.css` is the source of truth, and the only place a
colour is written down. `tailwind.config.ts` maps every colour key to a
variable from that file, so there are no `dark:` classes anywhere — a theme
is one attribute on `<html>`.

Two attributes, both set by the inline script in `index.html` before first
paint and kept right afterwards by `LanguageProvider` and `AdminDocument`:

| Attribute | Values | What it chooses |
| --- | --- | --- |
| `data-area` | `site`, `admin` | which palette: the public and student pages, or the dashboard |
| `data-theme` | `light`, `dark` | which version of it |

The `admin` blocks come last in the file and name both attributes, so the
dashboard wins over the public pair whatever the theme.

**The site** is cream (`--bg: #f3f1eb`) with white surfaces, near-black ink,
and **green as the one accent** — `--accent`, which is never the page, never
a surface and never body text. `--on-accent` is its label, `--accent-2` the
hover, `--accent-soft` the wash inside the button's arrow circle, and
`--green-text` is green used as text on the page's own background, where the
accent itself would be too dark to read small. Dark swaps the pair over:
`#111110` page, cream ink, and a lighter green that still clears 4.5:1
against its own label.

**The dashboard** is black on white, in English, and is untouched by any of
that: its accent is black, inverted to cream in dark so the primary button
stays visible either way.

Beyond colour, three things hold for every screen: every animation stops
under `prefers-reduced-motion`, tap targets are at least 44px, and focus is
always visible — where a field replaces the global outline it draws its own
border change and a 4px ring instead, which is a clear enough change to
stand in for it.

`designs/` and `../fayed-design` are the reference for structure, sizes,
spacing and behaviour. Where a static file disagrees with `tokens.css`,
`tokens.css` wins.

### Fonts

Two faces, self-hosted from `client/public/fonts/`, because a font request to
somebody else's domain is a round trip before the first word is drawn and a
third party on every page view.

| | Face | Files |
| --- | --- | --- |
| Latin | Instrument Sans | one variable `.ttf`, plus an italic variable |
| Arabic | IBM Plex Sans Arabic | three static `.woff2` — regular, medium, semibold |

`--font-sans` and `--font-arabic` in `tokens.css` name them, with
`system-ui` and the usual fallbacks behind the Latin one. `html[lang="ar"]
body` puts the Arabic face first and keeps Instrument Sans behind it for the
Latin that still appears on an Arabic page — an email address, a price,
"Bonus".

Arabic is not simply the same type at the same settings. Latin here is set
tight: `-0.01em` on the body and down to `-0.05em` on a heading, with a
1.0 line height. Arabic letterforms join, so that tracking closes gaps the
script needs, and that line height crowds its ascenders and clips its
descenders outright. So `letter-spacing` goes back to `0` and headings get
`line-height: 1.35`.

The Latin variable font is preloaded in the markup. The Arabic regular is
preloaded by the inline script, and only on a public page in Arabic: both
`@font-face` rules are declared for both languages — a browser downloads a
face only when something matches it — so that conditional preload is what
stops an English reader fetching a quarter of a megabyte they will never see,
and stops the Arabic one arriving a round trip late on the pages that do use
it. Medium and semibold are left to arrive with the headings that want them.

### The offer

The price is the server's, always. Nothing a student's browser sends decides
what anything costs, and no route accepts a price from one.

All money is **whole piastres** in an `Int` (1 EGP = 100), never a float, with
a currency code beside it. `Course.priceCents` is the full price, and `0`
means *not set yet* rather than free. Formatting — the separators, the digits,
where the currency sits — belongs to the language and happens in the
dictionaries, so the numbers that move around the code are plain.

`client/src/config/site.ts` holds the few facts the chrome states out loud:
the current price, the price it will go back up to, and how many places the
launch price covers. **They are constants for now and are about to stop being
any**: the owner sets them from the dashboard, and when that lands this file
becomes one fetch and nothing else in the client changes, because nothing else
in the client knows the price.

Where the figures appear: the green strip above the navbar, the phone buy bar,
and the price section on the home page. The rule for all three is the same —
while the figures are not known the space is kept so nothing jumps, and if
they cannot be had at all the strip and the figures are left out and the page
and its buttons still work. A site that will not load a price is still a site
somebody can read.
