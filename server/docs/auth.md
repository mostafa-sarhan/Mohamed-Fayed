# Authentication

Students sign up and sign in with an email and a password. The owner does not:
that account signs in at `/api/admin/auth/login` with a password and a code
from an authenticator app, and `POST /api/auth/login` refuses an `OWNER`
with the same answer it gives a wrong password — the student door does not
open for the owner, whichever password is put through it.

## The rule everything follows

**The backend trusts nothing from the client.** The access token carries two
ids and nothing else:

```json
{ "sub": "<user id>", "sid": "<session id>" }
```

No role, no status, no email. Every request looks the session and the user up
in the database and reads what it needs from the rows. That is what makes a
suspension or a revoked session take effect on the very next request, instead
of whenever a token happens to expire.

## Endpoints

| Method | Path | Guard |
| --- | --- | --- |
| POST | `/api/auth/register` | rate limit |
| POST | `/api/auth/login` | rate limit |
| POST | `/api/auth/google` | rate limit |
| POST | `/api/auth/refresh` | refresh cookie |
| POST | `/api/auth/logout` | refresh cookie, optional |
| GET | `/api/auth/me` | `requireAuth` |
| POST | `/api/auth/verify-email` | rate limit |
| POST | `/api/auth/resend-verification` | `requireAuth`, rate limit |
| POST | `/api/auth/change-email` | `requireAuth`, rate limit |
| POST | `/api/auth/forgot-password` | rate limit |
| POST | `/api/auth/reset-password` | rate limit |
| GET | `/api/auth/devices` | `requireAuth` |
| DELETE | `/api/auth/devices/:id` | `requireAuth` |
| POST | `/api/auth/devices/resolve` | `dc` cookie, rate limit |
| POST | `/api/admin/setup/check` | setup link, rate limit |
| POST | `/api/admin/setup/password` | setup link, rate limit |
| POST | `/api/admin/setup/totp/start` | setup link, rate limit |
| POST | `/api/admin/setup/totp/confirm` | setup link, rate limit |
| POST | `/api/admin/auth/login` | rate limit |
| POST | `/api/admin/auth/verify` | `asc` cookie, rate limit |
| POST | `/api/admin/auth/refresh` | `art` cookie |
| POST | `/api/admin/auth/logout` | `art` cookie, optional |
| GET | `/api/admin/account` | `requireAdmin` |
| POST | `/api/admin/account/password` | `requireAdmin` + code |
| POST | `/api/admin/account/recovery-codes` | `requireAdmin` + code |
| POST | `/api/admin/account/totp/start` | `requireAdmin` + password + code |
| POST | `/api/admin/account/totp/confirm` | `requireAdmin` + code |
| GET | `/api/admin/account/sessions` | `requireAdmin` |
| DELETE | `/api/admin/account/sessions/:id` | `requireAdmin` |
| POST | `/api/admin/account/sessions/revoke-others` | `requireAdmin` |
| GET | `/api/admin/students` | `requireAdmin` |
| GET | `/api/admin/students/export` | `requireAdmin` |
| GET | `/api/admin/students/:id` | `requireAdmin` |
| POST | `/api/admin/students/:id/access` | `requireAdmin` |
| POST | `/api/admin/students/:id/access/revoke` | `requireAdmin` |
| POST | `/api/admin/students/:id/suspend` | `requireAdmin` |
| POST | `/api/admin/students/:id/unsuspend` | `requireAdmin` |
| POST | `/api/admin/students/:id/devices/reset` | `requireAdmin` |
| GET | `/api/admin/course` | `requireAdmin` |
| PATCH | `/api/admin/course` | `requireAdmin` |
| PUT | `/api/admin/course/order` | `requireAdmin` |
| POST | `/api/admin/course/modules` | `requireAdmin` |
| PATCH | `/api/admin/course/modules/:moduleId` | `requireAdmin` |
| DELETE | `/api/admin/course/modules/:moduleId` | `requireAdmin` |
| POST | `/api/admin/course/lessons` | `requireAdmin` |
| GET | `/api/admin/course/lessons/:lessonId` | `requireAdmin` |
| PATCH | `/api/admin/course/lessons/:lessonId` | `requireAdmin` |
| DELETE | `/api/admin/course/lessons/:lessonId` | `requireAdmin` |
| POST | `/api/admin/course/lessons/:lessonId/files` | `requireAdmin` |
| GET | `/api/admin/course/lessons/:lessonId/files/:attachmentId` | `requireAdmin` |
| PATCH | `/api/admin/course/lessons/:lessonId/files/:attachmentId` | `requireAdmin` |
| DELETE | `/api/admin/course/lessons/:lessonId/files/:attachmentId` | `requireAdmin` |
| DELETE | `/api/admin/students/:id/devices/:sessionId` | `requireAdmin` |

Only `STUDENT` accounts are reachable under `/students`: the owner's own id
and an id that does not exist give the same 404, so the route cannot be used
to find out who is an admin. `/export` is declared before `/:id` so it is not
read as a student id.

Every write also passes the Origin check. Register, login, Google, refresh,
resolve and `/me` answer with the same user object:

```json
{
  "id": "...", "name": "...", "email": "...",
  "avatarUrl": null, "role": "STUDENT", "emailVerified": false
}
```

Errors are the usual `{ "error": { "code", "message" } }`. The codes this
module adds: `REGISTRATION_CLOSED`, `EMAIL_TAKEN`, `INVALID_CREDENTIALS`,
`ACCOUNT_SUSPENDED`, `UNAUTHENTICATED`, `FORBIDDEN`, `ORIGIN_NOT_ALLOWED`,
`RATE_LIMITED`, `GOOGLE_TOKEN_INVALID`, `DEVICE_LIMIT`, `DEVICE_COOLDOWN`,
`CHALLENGE_EXPIRED`, `DEVICE_NOT_FOUND`, `USE_LOGOUT`, `TOKEN_INVALID`,
`EMAIL_ALREADY_CONFIRMED`, `WRONG_PASSWORD`, `INVALID_CODE`, `PASSWORD_REQUIRED`, `NO_PENDING_TOTP`,
`CANNOT_REVOKE_CURRENT`, `CODE_LOCKED`, `NOT_FOUND`.

`/change-email` answers with the user object too, carrying the new address. The
other four email routes do not answer with a user. `/verify-email` returns
`{ "ok": true, "email": "..." }` — the address, so the page can name it — and
the other three return `{ "ok": true }`.

Two of them carry more than a message. `DEVICE_LIMIT` adds `devices`, and
`DEVICE_COOLDOWN` adds `retryAt`, because in both cases the page has to show
the user something specific rather than only report a failure. Anything else
stays a bare code and message.

## Signing in with Google

The browser gets an ID token from Google Identity Services and posts it to
`/api/auth/google`. The server verifies it against Google's keys with
`google-auth-library` — signature, audience (`GOOGLE_CLIENT_ID`), issuer,
expiry — and additionally insists on `email` and `email_verified`. Anything
wrong is one answer, `401 GOOGLE_TOKEN_INVALID`, so the endpoint cannot be
used to tell a bad signature from an unknown account. The credential is never
logged.

Nothing about any account is read until the token has been verified. After
that, in one transaction:

1. **`googleSub` matches** — sign in. This is the stable key and follows the
   person even if their Google address changes.
2. **Email matches** — link the account: set `googleSub` and `emailVerifiedAt`,
   and fill `avatarUrl` only if it is empty. A verified account keeps its
   password. An **unverified** account with a password is a pre-hijack: someone
   signed up with an address they did not own. Google has now proved who the
   address belongs to, so the password is cleared and every live session is
   revoked with `google_takeover`.
3. **Neither** — create a `STUDENT` with the email already verified. Only this
   branch is subject to `isRegistrationOpen`; the first two are a sign-in.

The role always comes from the server. The owner gets the same
`GOOGLE_TOKEN_INVALID` as a bad token, so this endpoint cannot be used to find
the owner's address; the owner signs in through the admin login.

There is no client secret in this flow, and none should be added. The client ID
is public and is the same value as the client's `VITE_GOOGLE_CLIENT_ID`.

## The two-device limit

A student may be signed in on two devices. A device is the `did` cookie, and
an active session is one that is neither revoked nor expired. The owner is
exempt — the limit exists to stop a bought course being shared, not to lock the
owner out of their own admin.

Every sign-in path goes through `startSession`, which in one transaction:

1. takes a row lock on the user (`SELECT ... FOR UPDATE`);
2. counts active sessions on **other** devices, and refuses with
   `409 DEVICE_LIMIT` if there are already `DEVICE_LIMIT` of them;
3. revokes any session this same device already had, with reason `replaced`;
4. creates the new session.

The lock is the part that matters. Counting and then creating is a read
followed by a write, and at READ COMMITTED two sign-ins can both read "one
slot free" before either writes, leaving three devices on a two-device
account. The lock makes them queue, so the second one counts the first one's
session. `tests/auth.devices.test.ts` proves it by holding the row in one
transaction and showing a sign-in blocks behind it.

Refusing checks before it writes, so a refused sign-in leaves the account
exactly as it was — including whatever session that device already had.

### The challenge

A refusal is a dead end unless the person can do something about it, but at
that moment they have no session. So the 409 carries two things: the list of
devices in the body, and a short-lived `dc` cookie.

The `dc` cookie holds a signed token `{ sub, did, purpose: "device_challenge" }`,
good for five minutes, `httpOnly`, scoped to `Path=/api/auth/devices`. It is
never in the body, so no script on the page can read it. It is not a session:
it cannot read anything or act as the user. All it says is that this browser
passed the credential check a few minutes ago — which is exactly what choosing
a device to sign out requires.

`POST /api/auth/devices/resolve` takes `{ sessionId }` and checks the token's
signature, expiry and purpose, and that its `did` matches the request's own
`did` cookie — so a copied cookie is no use from another browser. Any failure
is `401 CHALLENGE_EXPIRED`. Then, in one transaction under the same row lock:
revoke the chosen session (`device_removed`), re-check the limit, stamp
`lastDeviceRemovalAt`, and create the session for this device. The `dc` cookie
is cleared on the way out, so it cannot buy a second swap.

### The cooldown

`DEVICE_REMOVAL_COOLDOWN_MS` is seven days. Without it the limit would mean
nothing: a shared password would simply rotate through the sign-out button all
day. Inside the window, both resolve and `DELETE /api/auth/devices/:id` answer
`429 DEVICE_COOLDOWN` with `retryAt`.

`DELETE /api/auth/devices/:id` is the signed-in version, for the device list on
the account page. It refuses the caller's own session with `400 USE_LOGOUT` —
signing out is free and should not spend the week's device change — and
answers `404 DEVICE_NOT_FOUND` for a session that is not the caller's, so it
cannot be used to probe for session ids.

### What is recorded

Every refusal writes a `DeviceAttempt` row: user, device id and label, IP, user
agent, and one of `REFUSED`, `RESOLVED`, `COOLDOWN`. It is written outside the
transaction that produced it, because a refusal rolls its transaction back and
the record that it happened has to survive that.

The students module counts sessions and attempts together, because an account
being passed around shows up as refusals rather than sessions — the limit is
exactly what stopped those sessions existing. It counts a session by its
`lastSeenAt`: the question is which devices have been *used* lately, and a
phone signed in last year and opened this morning is one of them.
`resetDevices` clears an account's devices and its cooldown, and the owner's
student page is what calls it.

## Passwords

argon2id, with OWASP's recommended parameters: **19 MiB of memory, two passes,
one lane**. Memory is the parameter that matters — it is the one resource an
attacker cannot buy cheaply in parallel, so it is what makes a GPU farm
expensive. Two passes keeps a single hash around 50 ms, which a login can
afford and a cracker cannot.

The salt is random per hash and the parameters are stored inside the digest, so
they can be raised later without invalidating the hashes already stored.

A login against an unknown email still runs a verify, against a dummy hash with
the same parameters. Without it, a missing account answers in a millisecond
while a real one takes fifty, and that gap alone tells an attacker which emails
are registered.

### The owner's password rules

Twelve characters where a student's needs eight, and three rules the server
enforces itself:

- **Not the address.** Neither the whole email nor its local part may appear
  in it.
- **Not the name.** No word of three characters or more from the name on the
  account.
- **Not the one already in use.** Checked against the stored hash on a
  change, so it holds whatever is sent as the current password.

The browser checks the first two as the page is typed, which is the version
the owner sees. That check is a courtesy to the person filling the form in,
not a rule: anything skippable by sending the request directly is not
protecting anything. These live in `lib/auth/admin-password.ts` and run in both
`setup/password` and `account/password`.

They cannot be Zod schemas, because the rule is about the account and the
schema never sees it — so they throw a `ZodError` instead, which the error
handler turns into the same `422 VALIDATION_FAILED` with the same `issues`
shape. The page needs no second code path: the sentence arrives under the
field it is about, the same as "too short" does.

The rule is deliberately narrow. It is not a dictionary or a strength meter —
it bans the first thing somebody who has seen the site would guess for this
particular account, and nothing more.

## Tokens, cookies and sessions

**Access token** — a JWT, HS256, 15 minutes, signed with `JWT_SECRET`. Short,
because it cannot be revoked before it expires. Verification pins the algorithm
to HS256, which is what stops a token asking to be checked with `none`.

**Refresh token** — 32 random bytes, base64url. Opaque: it means nothing
without the row it points at. Only its SHA-256 hash is stored, so a leaked
database cannot be replayed. Plain SHA-256 and not argon2, because the input is
already 32 random bytes and there is no dictionary to slow an attacker down in.

**Session** — one row per signed-in device, 30 days, on a sliding window: a
rotation pushes `expiresAt` out again, so a session in daily use stays alive
and one left alone for thirty days dies.

| Cookie | Holds | Path | Lifetime |
| --- | --- | --- | --- |
| `at` | access token | `/` | 15 minutes |
| `rt` | refresh token | `/api/auth` | 30 days |
| `did` | device id | `/` | 1 year |

All three are `httpOnly` and `SameSite=Lax`, and `Secure` when `NODE_ENV` is
production. The tokens appear in cookies and nowhere else — never in a response
body, never in a log. `rt` is scoped to `/api/auth` because those are the only
routes that read it.

`did` survives logout: it identifies the browser, it is not a way in, and
keeping it means the device list still recognises the machine next time.

### Rotation, the grace window, and replay

Every `/refresh` issues a new refresh token, keeps the hash it just retired in
`Session.previousRefreshTokenHash`, and stamps `Session.rotatedAt`. The retired
hash is what makes a replay visible afterwards; `rotatedAt` is what stops an
innocent one from looking like an attack.

**The grace window.** Rotation plus strict replay detection logs real people
out. Two tabs that wake together both send the same cookie: one wins, and the
loser arrives holding a token that was retired microseconds earlier. A flaky
network that makes a client retry does the same thing. Treating that as theft
would end a session nothing was wrong with.

So a retired token presented within **`CONCURRENT_REFRESH_GRACE_MS`, 30
seconds** of the rotation is treated as a concurrent refresh. The session is
left exactly as it is — no revocation, and no second rotation — and the
response carries a fresh `at` cookie and nothing else. The browser already has
the current `rt` from whichever request won, and re-sending one here would undo
that rotation.

Thirty seconds covers a racing tab or a retry over a slow connection, and is
short enough that a stolen token is useless by the time anyone could act on it.
The grace path still checks everything else: a revoked or expired session, or a
suspended account, fails exactly as it would elsewhere.

**Outside the window** there is no innocent explanation. The session is revoked
with `revokeReason: "refresh_reuse"` and an `auth.refresh_reuse` audit row is
written. Either the token was stolen and the thief is a step behind the real
browser, or it was stolen after use and the real browser is — there is no way
to tell which from here, so the session ends and both sides have to sign in
again.

**One rotation per token.** The rotation is a compare-and-swap: the presented
hash is in the `WHERE` clause of the update, so of two requests arriving
together exactly one can rotate. The loser writes nothing and takes the
retired-token path above. Without that condition both would write, and the
first of the two new tokens would be left pointing at nothing — logging out the
browser that happened to keep it.

## Rate limits

All of them live in one object, `RATE_LIMITS` in
`src/middlewares/rate-limit.ts`, with a comment on each saying why it is keyed
the way it is.

The thing that shapes the whole table: most of our students are on Egyptian
mobile networks, which put thousands of subscribers behind a handful of public
addresses (CGNAT). **An IP is not a person.** A limit tight enough to stop one
abuser, counted per IP, turns away a whole carrier. So every tight limit is
keyed on the account, the session or the address being attacked, and the per-IP
numbers are set where only a flood reaches them.

| Endpoint | Tight limit | Flood guard |
| --- | --- | --- |
| `/register` | 5 per hour, per email address | 30 per hour, per IP |
| `/login` | 5 per 15 min, per IP + email | 100 per 15 min, per IP |
| `/google` | — | 60 per 15 min, per IP |
| `/refresh` | 30 per 15 min, **per session** | 600 per 15 min, per IP |
| `/devices/resolve` | 10 per 15 min, **per user** | 60 per 15 min, per IP |
| `/forgot-password` | 5 per hour, per email address | 100 per hour, per IP |
| `/resend-verification` | 3 per hour, **per user** | 100 per hour, per IP |
| `/change-email` | 5 per 15 minutes per user, and 5 per hour per address | 100 per hour, per IP |
| `/verify-email` | — | 100 per hour, per IP |
| `/reset-password` | — | 60 per hour, per IP |
| `/admin/setup/*` | 30 per hour, **per setup token** | 60 per hour, per IP |
| `/admin/auth/login` | 5 per 15 min, **per account** — and a separate 5 per 15 min for each device the account already knows | 60 per 15 min, per IP |
| `/admin/auth/verify` | 10 per 15 min, **per account**, and 5 attempts per challenge | 60 per 15 min, per IP |
| `/admin/account/*` (the routes that take a code) | 5 wrong codes per 15 min, **per account** | — |

The second bucket on `/admin/auth/login` exists because the first one, alone,
is a way to lock the owner out. There is one admin account, its address is on
the owner's own website, and five wrong passwords every quarter of an hour —
from any address, so the per-IP limit does not help — would keep the one
person who needs the dashboard out of it for as long as somebody kept typing.

A device with a row in `AdminKnownDevice`, which is only ever written after a
sign-in that succeeded, is counted in a bucket of its own. The `did` cookie is
no credential and buys nothing by itself: a forged one, a fresh one, or one
belonging to another account all fall back to the shared bucket. The answer is
identical either way — the same 401 for a wrong password, the same 429 when a
bucket is spent — so this cannot be used to find out whether an address or a
device is known. `identifyKnownAdminDevice` does the lookup, after the per-IP
guard so that a flood is turned away before it costs a query.

The last row is not in `RATE_LIMITS`, because it is not that kind of limit:
it counts failures rather than requests, it has to survive a restart, and it
locks rather than merely refusing. It lives in the database — see
`ACCOUNT_CODE_ATTEMPTS`, and "Five wrong codes" below.

Two limits guard the owner's code, and they do different jobs. A challenge
allows five attempts; the per-account limit on `/verify` allows ten in a
quarter of an hour **across every challenge**, keyed on the account the
challenge belongs to. So abandoning a challenge and starting another does not
buy five fresh guesses: the second one runs out of the account's allowance
after five more, and the third gets nothing. Minting challenges is itself
capped at five logins per quarter-hour, which runs out sooner.

Two of these need a subject that is not in the request as it stands, so a small
middleware works it out once and leaves it on `req.rateSubject`
(`src/middlewares/rate-subject.ts`). The cheap per-IP guard runs **first**, so
a flood is turned away before any of that work happens.

- **Refresh** is keyed on the **session id**, not the refresh token. The token
  rotates on every success, so a token key would hand a client stuck in a loop
  a fresh bucket each time round. The lookup matches
  `previousRefreshTokenHash` too, so both sides of a rotation count as the one
  session they are.
- **Resolve** is keyed on the user id from the device challenge, which is a
  signed token — no database needed.
- **Resend** is keyed on the user id `requireAuth` read from the database, so
  the guard runs first and `identifyAuthUser` only copies it across.
- **Reset** has no tight limit and does not need one: a token is 32 random
  bytes and nobody guesses one. Its per-IP guard is about argon2 — every
  attempt hashes a password, which costs 19 MiB and ~50 ms whatever the token
  turns out to be, so without a cap a few hundred made-up tokens is a
  memory-exhaustion attack with no account involved at all.

A request the tight limiter cannot attribute to anyone is **skipped**, not
given a shared bucket. A signed-out visitor's client calls `/refresh` once on
load; bucketing those by IP would put a carrier's worth of them in one
thirty-wide bucket, which is the problem this is here to avoid.

### What `req.ip` is, and why it matters

Every per-IP number above is only as good as `trust proxy`. In production
`TRUST_PROXY` **must** be the number of proxies actually in front of the
process — count the CDN or tunnel and the platform's own router separately.

- Too low, and `req.ip` is the proxy: every student shares one bucket.
- `true`, and `X-Forwarded-For` is whatever the client wrote: no per-IP limit
  means anything.

The app logs a warning at startup for both mistakes
(`src/config/proxy.ts`), and `.env.example` spells out how to count the hops.

## Guards

**`requireAuth`** verifies the token, then loads the session (must exist,
belong to the token's subject, not be revoked, not be expired) and the user
(must exist and be `ACTIVE`). It attaches `{ userId, sessionId, role }`, with
the role read from the row. A suspended account gets 403 and its session
revoked on the spot. `lastSeenAt` is written at most once a minute, so a
signed-in user browsing does not turn every read into a write.

**`requireAdmin`** is the same idea for the dashboard, and checks four things,
all from the database: the session exists, its `kind` is `ADMIN`, it is live,
and the account behind it is `OWNER` and `ACTIVE`. A caller with no session
gets 401. **A signed-in student gets 404** — built with the same message as
the app's own not-found handler, so a guarded route and a URL that was never
there are indistinguishable from outside. 403 would confirm that `/api/admin`
is a real place with something behind it.

**`requireRole(role)`** compares against that same database-read role. Nothing
uses it yet.

**No route asks for a confirmed address.** Checkout did, and it sent somebody
who was ready to pay to go and look for an email. The join page shows the
address before the payment, `/change-email` corrects it until it is confirmed,
and the page after the payment asks for the confirmation.

**`originCheck`** refuses a `POST`/`PUT`/`PATCH`/`DELETE` whose `Origin` is not
`CLIENT_ORIGIN`. This is the second half of the CSRF defence — `SameSite=Lax`
is the first — and it fails closed if a browser ever disagrees about what "same
site" means. A missing `Origin` passes: curl sends none, and a browser always
sends one on a cross-origin write, so its absence is not the attack.

**Rate limits** are the table above. One detail that belongs here rather than
there: IPv6 addresses are counted per /56 block, because a single machine is
routinely handed trillions of individual v6 addresses, and counting them one
by one would be counting nothing.

What `req.ip` means depends on `TRUST_PROXY`. Set it wrongly and a caller can
forge `X-Forwarded-For` to walk around every limit, so it stays `false` unless
a proxy really is in front.

## Audit

`auth.register`, `auth.login`, `auth.login_failed`, `auth.logout`,
`auth.refresh_reuse`, `auth.google_login`, `auth.google_link`,
`auth.google_takeover`, `auth.device_limit`, `auth.device_removed`,
`auth.device_cooldown`, `auth.devices_reset`, `auth.email_verified` and
`auth.password_reset`, each with the IP and user agent. The dashboard adds
`admin.setup_completed`, `admin.login_password_ok`, `admin.login`,
`admin.login_failed`, `admin.login_challenge_failed`, `admin.new_device`,
`admin.logout`, `admin.password_changed`, `admin.recovery_codes_regenerated`,
`admin.totp_rotation_started`, `admin.totp_rotated`, `admin.session_revoked`
`admin.sessions_revoked` and `admin.code_lock`. The course section adds
`course.published`, `course.unpublished`, `course.module_created`, `course.module_renamed`,
`course.module_deleted`, `course.lesson_created`, `course.lesson_updated`,
`course.lesson_deleted`, `course.reordered`, `course.file_added`,
`course.file_renamed` and `course.file_removed`. Never a password, a
token or a cookie: these rows are meant to be read by a person and they outlive
the request. A failed write is logged and swallowed — losing a log line is bad,
failing a sign-in that already succeeded is worse.

## Email: confirming an address, and getting back in

Two links, both one-time, both the same shape as a refresh token: 32 random
bytes, base64url, stored only as a SHA-256 hash in `EmailToken`. Plain SHA-256
and not argon2, for the same reason — the input is already 32 random bytes and
there is no dictionary to slow anyone down in. A leaked database holds nothing
anybody can click.

| Purpose | Lives | Sent when |
| --- | --- | --- |
| `VERIFY_EMAIL` | 24 hours | sign-up with a password, and "resend link" |
| `RESET_PASSWORD` | 30 minutes | "forgot password", for an active non-owner |

**Issuing one invalidates the account's older unused tokens of the same
purpose** — by marking them used, so "no longer valid" has one mechanism
rather than two. Pressing resend and then clicking the first link should not
work: the point of asking again is that the first one went astray.

**One answer for everything that can be wrong with a link.** Forged, expired,
already used, or issued for the other purpose: all of them are
`400 TOKEN_INVALID`. "Already used" would say an account exists and that
somebody got the mail; "expired" would say roughly when it was sent. Neither is
a question these endpoints are here to answer, and neither helps the person who
just needs a fresh link. Spending a token is a compare-and-swap with
`usedAt: null` in the `WHERE` clause, so a double-clicked link resets one
password rather than two.

Google accounts never get a confirmation email: the address arrived already
proven.

### What each endpoint does

**`/verify-email`** takes a token and no session — the usual case is signing up
on a laptop and opening the link on a phone. Already-confirmed answers 200,
because the person did what the email asked and the address is confirmed. That
is about the *account*, not the link: the token is still spent on the way
through, so the same link a second time gives the expired page.

**`/change-email`** corrects an address that was typed wrong, and only while
nobody has confirmed it. It asks for the password again, refuses an address
somebody else has with the same `EMAIL_TAKEN` as sign-up, and kills every link
already sent to the old address in the same transaction: one of them is in a
stranger's inbox. A wrong password is 403 `WRONG_PASSWORD` and not 401, which
the browser would read as "your session has ended".

**`/resend-verification`** answers 200 whether or not anything was sent. The
bar that offers the button is only drawn for an unconfirmed account, and
answering differently would make this the one place in the app that reports
whether an address is confirmed.

**`/forgot-password`** always answers `200 { ok: true }`, and in the same time
for every address. Who actually gets a message:

| | Mail | Why |
| --- | --- | --- |
| No account | no | the address is not ours to write to |
| Active student | **yes** | |
| Google-only, no password | **yes** | this is how they get a first password |
| Suspended | no | a new password would not get them in |
| The owner | no | that account resets through the admin flow, with two-factor |

The timing is structural rather than padded. The request path is **one indexed
lookup** whatever the answer is; the decision, the token and the message all
happen after the response, in `afterResponse`, where their cost cannot be
measured from outside. Deciding inside the request and only sending afterwards
would still have leaked — a real address would have paid for two extra writes
before the 200 went out.

**`/reset-password`** does three things besides setting the password, and each
has a reason:

- **Revokes every session**, reason `password_reset`. If the reset is happening
  because somebody else had the account, changing the password alone leaves
  them signed in on their own device with a thirty-day refresh token.
- **Marks the address confirmed** if it was not already. They read the link we
  sent there, which is the same proof the confirmation email asks for.
- **Creates no session.** A link in an inbox is not a way into the account,
  which is most of what the reset was for. The response clears `at`, `rt` and
  any `dc` instead.

### The mailer

`src/lib/mail/mailer.ts` is one interface — `send({ to, subject, html, text })` —
and three transports behind it. Nothing above that line knows about SMTP and
nothing below it knows what a verification link is.

| Transport | When |
| --- | --- |
| SMTP (nodemailer) | the default |
| console | `NODE_ENV=development` **and** `MAIL_TRANSPORT=console` |
| discard | `NODE_ENV=test` |

The console transport prints the subject, the recipient and the link, which is
the whole substitute for an inbox while working locally. It is ignored outside
development: a production process that quietly printed its reset links instead
of sending them would look exactly like one that works. The discarding
transport is the guard that makes the suite safe to run with live credentials
in `.env`, the same idea as the test-database check in
`tests/setup/test-env.ts`; a test that wants to read a message installs a
recorder with `setMailer`.

**TLS is not optional and not a default.** `env.ts` refuses to start unless the
port and `SMTP_SECURE` agree: 465 with `secure: true` is TLS from the first
byte, 587 with `secure: false` starts in the clear and the transport sets
`requireTLS`, so a server that declines to upgrade is an error rather than a
plaintext send carrying the SMTP password. Any other pairing either hangs or
sends in the open, and both are quiet.

**A send never changes the answer.** Everything goes out through
`afterResponse` (`src/lib/after-response.ts`): the endpoint has already
answered, and a provider having a bad afternoon must not turn "we have sent you
a link" into a 500 after the token was written and the link in the inbox works.
Failures are logged with the recipient masked — `n***@example.com`, and
addresses the mail server quoted back at us are masked too, because a log line
naming who asked for a password reset is a list of this platform's students.
The plain token exists only long enough to go in the message: never stored,
never logged, never in an audit row.

The templates in `src/lib/mail/mail-templates.ts` are the files in `designs/email/`
turned into functions, and they keep that file's constraints because an inbox
is not a browser: tables for layout, every style inline, 600px, no external
stylesheet and no images. Light only — mail clients recolour dark-mode messages
by guesswork, and a black-on-black button is worse than a light one in a dark
client. Every interpolated value is escaped; `name` comes from a sign-up form.

## The owner's door

The dashboard is a different door with a different key. The owner does not
sign in at `/api/auth` at all — that endpoint refuses an `OWNER` account with
the same answer it gives a wrong password, and so does Google sign-in, so
neither can be used to find out which address belongs to the owner.

### Becoming the owner

There is no endpoint that creates an admin. The only path is a shell on the
server:

```bash
npm run admin:setup                # start, or resume an unfinished setup
npm run admin:setup -- --reset     # start again on an account already set up
npm run admin:setup -- --transfer  # move the dashboard to OWNER_EMAIL
```

It finds (or creates) the `OWNER_EMAIL` account, prints a link good for thirty
minutes, and invalidates any earlier one. `--reset` first clears the password,
the TOTP secret and the recovery codes, and signs every dashboard session out.
Without `--reset` it refuses to touch an account that is already set up.

### One owner, and it is the account `OWNER_EMAIL` names

Two conditions, never one: the `OWNER` role is the database's answer to "who
runs this site", and `OWNER_EMAIL` is the configuration's. `isOwnerUsable`
requires both, plus an active status, and it is the check behind the password
step, the code step, the refresh, and `requireAdmin` — so all four read the
same rule from one place.

This matters when the setting moves. Checking only the role, as the code used
to, meant that pointing `OWNER_EMAIL` at a new address left the previous one a
working owner: same password, same authenticator app, same recovery codes, the
exact account the change was meant to retire. Now that account cannot sign in,
and a session it already holds stops working on its next request.

It does still hold the role, which is a loaded gun if the setting is ever
moved back, so `admin:setup` refuses to run while another account has it and
prints what it found. `--transfer` is the way through, and in one transaction
it takes away everything that account could sign in with: the role, its
dashboard sessions, any open sign-in challenge, any unused setup link, the
authenticator row, the recovery codes and its known devices. An audit row
says where the dashboard went. The account itself stays, as an ordinary
student — deleting it would take its enrolments and payments with it, and the
person is not necessarily gone, just not the owner.

The link is an `EmailToken` with purpose `ADMIN_SETUP` — the same 32 random
bytes, the same SHA-256-at-rest, the same "a new one kills the old one" rule
as a password-reset link. One difference: it is **checked on every step and
spent only on the last one**, because setting up is four requests with a QR
code in the middle of it. `findUsableEmailToken` is the check,
`spendEmailToken` is the spending.

The steps, in order, all under `/api/admin/setup`:

| Step | Needs | Gives |
| --- | --- | --- |
| `check` | the token | `{ ok, email, passwordSet }` |
| `password` | the token, 12–128 characters | `{ ok }` |
| `totp/start` | the token, a password already set | `{ otpauthUrl, qrDataUrl, secret }` |
| `totp/confirm` | the token, a code from the app | `{ ok, recoveryCodes }` |

`totp/start` can be called again — it replaces the pending secret, so scanning
the wrong thing is fixed by pressing the button again. `totp/confirm` is the
only step that spends the link, and it does so in the same transaction that
makes the secret live and writes the recovery codes.

**A pending secret is good for ten minutes**, counted from `pendingStartedAt`,
and this is the same for setup and for moving phones. Past that it answers
`409 NO_PENDING_TOTP`, exactly as if nothing had been started: both mean "scan
a new one", which is what the page does with it. Ten minutes is well past the
slowest honest scan and short enough that a QR code left on a screen, in a
screenshot or in a tab somebody walks back to is no longer worth anything.
Changing the password clears a pending secret too — whoever started that move
had the old password.

A bad link answers `400 TOKEN_INVALID`, as everywhere else. A **wrong code**
answers `401 INVALID_CODE` and leaves the link alone: mistyping six digits is
the most ordinary thing that can happen here, and it should cost one more try,
not a trip back to the command line.

Finishing setup does not sign anyone in. The owner goes to the sign-in page,
which is also the first test that the app they just enrolled works.

### TOTP, and the secret that cannot be hashed

Plain RFC 6238: SHA-1, six digits, a thirty-second step, ±1 step accepted.
SHA-1 is not a judgement — TOTP uses it inside HMAC, where its collision
weakness does not apply, and Google Authenticator ignores the `algorithm`
parameter anyway, so anything else produces a QR code that scans and then
never works.

Every other credential here is a one-way hash. A TOTP secret cannot be: the
server has to reproduce codes from it. That makes it the one value where a
database dump is enough to impersonate the owner's phone, so it is encrypted
with **AES-256-GCM** under `TOTP_ENC_KEY` (32 bytes, base64). GCM rather than
plain AES because the secret has to come back *and* be recognisably
untampered-with: a row edited in the database fails to open rather than
decrypting to a secret of somebody else's choosing. The server refuses to
start if the key is missing or the wrong length.

**One code, once.** `AdminTwoFactor.lastUsedStep` holds the time step of the
last accepted code, and anything at or before it is refused. Without that, a
code read off a screen stays good for the rest of its thirty seconds and the
window either side — ample for someone watching.

### Recovery codes

Ten, `xxxx-xxxx`, from an alphabet with the look-alikes taken out: no `0`/`o`,
no `1`/`l`/`i`. Shown once and never again.

They are stored as **keyed** hashes, not plain SHA-256. Eight characters of a
31-letter alphabet is around forty bits, and a plain digest of forty bits is
not a one-way function in any useful sense — a leaked table is seconds of
brute force. Keying the hash with `TOTP_ENC_KEY` means an attacker holding
only the rows is back to guessing against a live server, where the rate limits
are. (Refresh tokens and email links are 32 random bytes, so plain SHA-256 is
right for those and this is not needed.)

Checking one fetches the account's unused codes and compares every row in
constant time, then spends the match with a compare-and-swap.

### Signing in, in two steps

`POST /api/admin/auth/login` takes an email and a password and answers
`{ "step": "code" }` — **no session, no access token, nothing that can read
anything.** Every way it can fail gives one `401 INVALID_CREDENTIALS`: no such
address, wrong password, a student's account, a suspended one, or the owner
before setup is finished. A wrong address still verifies the submitted
password against a dummy hash, so "no such account" costs the same fifty
milliseconds as "wrong password".

What it does create is a row in `AdminSignInChallenge` — a row rather than a
signed token, because it has to carry a count that survives the request. It is
hashed at rest, lives five minutes, allows five wrong codes, and records the
device that proved the password. Starting a new sign-in consumes the previous
challenge, so an abandoned one does not sit there with five attempts of its
own.

`POST /api/admin/auth/verify` takes `{ code }` — six digits **or** a recovery
code, told apart by shape on the server rather than by which field the client
filled in. The challenge must be live, unspent, under its attempt limit, and
**presented from the same browser**: a challenge cookie copied to another
machine finds a device id that does not match and is worth nothing there.

On success the challenge is spent, an `ADMIN` session is created, and the
answer is `{ ok: true }` — plus `recoveryCodesLeft` if a recovery code was
what got them in, and only then.

### Admin sessions

The same `Session` table as students, marked `kind: ADMIN`. One table because
rotation, the grace window, replay detection and revocation are already built
and tested against it, and a second implementation of those three hard parts
is a second place for a subtle difference to hide. `rotateRefreshToken` takes
the kind and is shared; only the token minted at the end differs.

What the marker buys:

- **Separate cookies**, by name and not only by path: `aat` (access, path
  `/api/admin`) and `art` (refresh, path `/api/admin/auth`), both `SameSite=
  Strict` where the student cookies are `Lax`. Paths do not isolate cookies —
  a browser will hold two called `at` and send both, in an order nothing
  specifies — so the names differ. The owner can be signed in to the dashboard
  and signed out of the site in one browser.
- **Exempt from the two-device limit**, and invisible to it. `activeSessions`
  filters to `STUDENT`; `activeAdminSessions` is the dashboard's counterpart.
- **An absolute thirty days.** A student's window slides with use; an admin
  session's expiry is counted from the sign-in that made it and never moves,
  so the dashboard asks for the password and a code again on a fixed schedule
  rather than never.
- **Kept apart in both directions.** `requireAuth` refuses an `ADMIN` session,
  the student refresh endpoint will not rotate one, and the admin access token
  carries a purpose claim a student's token does not have.

### A browser the owner has not used before

`AdminKnownDevice` holds a hash of the `did` cookie — recognising a returning
device does not require being able to name it. A miss writes the row and sends
the owner an email: the time in UTC, the browser and system from the user
agent, and a line saying to change the password if it was not them. There is
no "this was me" button: a link that dismisses a security warning is a link
worth sending to the owner by somebody else.

It goes out through `afterResponse` like every other message here. A sign-in
that worked must not fail, or wait, because a mail server is slow.

### Changing the locks

Everything under `/api/admin/account` is behind `requireAdmin`, and every
action that changes a credential **also asks for a code**. A session is proof
of who was at the keyboard when it was made, not of who is there now, and
these are the actions that decide who can sign in tomorrow.

| Action | Asks for | Also does |
| --- | --- | --- |
| `POST /password` | current password, new password, code | revokes every *other* admin session, consumes any open sign-in challenge, clears any pending secret, emails the owner |
| `POST /recovery-codes` | code | replaces all ten; the old ones stop working; emails the owner |
| `POST /totp/start` | password, code | new pending secret, good for ten minutes; the old app keeps working |
| `POST /totp/confirm` | a code from the **new** app | swaps it in, revokes every *other* admin session, emails the owner; leaves the recovery codes alone; recovery codes are not accepted here |
| `GET /sessions` | — | never returns a token value |
| `DELETE /sessions/:id` | — | not the current one; 404 for an id that is not the owner's |
| `POST /sessions/revoke-others` | — | keeps the one asking |

### Five wrong codes

An admin session is easier to come by than it should be — a laptop left open,
a cookie lifted — and every route in the table above exists to change a
credential. Without a limit the code is the last thing standing and it is
worth a million guesses, so there are five.

Counted **per account**, not per session or per address: it is the account
being attacked, the attacker already holds a session, and there is only one
owner. Opening a second session buys no second allowance. The five are shared
across all four routes, so a guesser cannot take five at `/password` and five
more at `/recovery-codes`, and a wrong recovery code counts the same as a
wrong six digits. **A code that works clears the count**, so the owner never
meets this.

The fifth wrong code does three things beyond refusing: it locks those routes
for fifteen minutes (`429 CODE_LOCKED`, with `retryAt`), it revokes the
session that was guessing, and it emails the owner. A lock alone would leave
whoever is at the keyboard signed in and waiting, and would tell the owner
nothing. Only that one session is revoked — signing every session out would
turn five wrong codes into a way for anyone holding one session to sign the
owner out of the others. The routes that take no code keep working for
everybody else.

The attempt is **spent when it starts, not when it fails.** That is the whole
defence against a burst: a counter that only moved on failure would leave a
window between the read and the write as wide as an argon2 hash — long enough
for a hundred simultaneous requests to each read zero and each take a guess.
One `UPDATE` both tests the allowance and consumes it, Postgres serialises
concurrent updates to the row, and a code that turns out to be right clears
the count again. A test fires twenty-five at once and counts how many ever
reach a code check; the answer is five.

Moving to a new phone keeps the old one working until the new one proves it
has the secret — if the new phone is dropped between scanning and confirming,
nothing has been lost. And it leaves the recovery codes alone on purpose:
they are the way back in when the phone is gone, and silently invalidating
them while swapping phones is how someone ends up locked out holding a list
that no longer works.

**A completed move signs every other session out.** The reason the owner is
moving may be that the old phone is gone, and every other session was opened
with the app that is being retired; a thirty-day refresh token in the hands
of whoever found the phone is exactly what this has to take away. The session
doing the moving stays, because the person using it has just proved they hold
the new phone. The dialog says so before the owner commits, and the page
reports how many went.

### One code, once

A TOTP code is six digits that are valid for a thirty-second window, and
`lastUsedStep` is what stops the same one being used twice inside it. Reading
that value, deciding, and then writing it unconditionally is not enough: two
requests carrying one code both read the old step, both find the code valid,
and both write the same new one, so one code opens two doors.

So the step is **claimed, not recorded**. The update has to match a row whose
step is still behind this one *and* whose secret is still the one that was
checked; if no row matches, the code is refused. Postgres settles the race.
Tests fire two sign-ins, two account actions and two phone-move confirmations
at once, each pair carrying one code, and count one success each time.

A pending secret keeps its own step, in `pendingLastUsedStep`. Sharing the
live one would refuse the new app's first code whenever the owner scans
inside the same thirty seconds as the code that authorised the move — which
is the normal speed of doing it. When the secret is promoted, its step
becomes `lastUsedStep`, so the confirming code cannot be replayed against the
app it just enrolled.

### Five wrong codes at the door

The limit above is for the signed-in account routes. The sign-in challenge
has its own: five wrong codes and it is consumed, and like the account
routes, **the attempt is claimed before the code is checked** — one statement
that both tests the allowance and spends it, so a burst of parallel guesses
cannot overrun five.

Reaching that step at all means the password was right. So the fifth wrong
code also writes to the owner, and the message says the one thing they can
act on: change the password. **At most one an hour**, claimed with a
conditional update on `challengeWarningAt` so a hundred parallel attempts
produce one email. Rate-limiting it is not politeness — a warning that
arrives a thousand times in a night is one its reader learns to filter.

### What the owner is told

Four messages, all sent after the response, none carrying a secret, a code or
a recovery code:

| When | Says |
| --- | --- |
| A sign-in from a device not seen before | when, which device, what to do if it was not them |
| A recovery code opens the dashboard | when, which device, how many codes are left |
| The authenticator app is moved | the old app has stopped working, other sessions are out, recovery codes unchanged |
| The recovery codes are replaced | any list written down before has stopped working |
| Five wrong codes at the door | somebody has the password; change it. Once an hour at most |

Each goes out through `afterResponse` and `sendQuietly`: an action that
succeeded must not fail, or wait, because a mail server is slow, and there is
nobody to tell about a failure who is not already reading the dashboard.

## What calls this

The owner's dashboard, all of it loaded on demand so a student never downloads
it: `/admin/setup` and `/admin/login` at the door, and the sections behind it.
It keeps its own session, separate from the student one, and its own refresh:
a browser can hold both at once, which is why the guard answers 404 rather
than 401 to a signed-in student, and why the client tries one refresh on a 404
from `/admin/account` before deciding the owner is signed out.

`/admin/account` is the owner's own security screen — the password, the
recovery codes, moving to a new phone, and the devices the owner is signed in
on. Every action there spends a code, which is what the rate limit above is
counting.

`/admin/students` is the other side of the same machinery: the owner looking
at a student's devices rather than their own. It counts devices with its own
queries — one shared window definition for the flagged list, the detail and
the CSV — and reuses `resetDevices`, passing the real request origin so the
audit row says where the reset came from. See the Students section of the
top-level [README.md](../../README.md).

## Not built yet

Payments, the course, coupons, the home page and settings: each has its
address and its page in the frame, and nothing behind it yet.
