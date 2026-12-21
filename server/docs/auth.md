# Authentication

Students sign up and sign in with an email and a password. The owner does not:
that account gets its own admin route with two-factor, and until it exists
`POST /api/auth/login` refuses an `OWNER` with the same answer it gives a wrong
password.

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
| GET | `/api/auth/devices` | `requireAuth` |
| DELETE | `/api/auth/devices/:id` | `requireAuth` |
| POST | `/api/auth/devices/resolve` | `dc` cookie, rate limit |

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
`CHALLENGE_EXPIRED`, `DEVICE_NOT_FOUND`, `USE_LOGOUT`.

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

`getDeviceStats` and `listUsersByDeviceUsage` read sessions and attempts
together, because an account being passed around shows up as refusals, not
sessions — the limit is exactly what stopped those sessions existing.
`resetDevices` clears an account's devices and its cooldown for support. None
of the three is on a route yet; the owner's screens come later.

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
| password reset, resend (next stage) | 5 per hour, per email | 100 per hour, per IP |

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

**`requireRole(role)`** compares against that same database-read role. Nothing
uses it yet; the admin routes will.

**`originCheck`** refuses a `POST`/`PUT`/`PATCH`/`DELETE` whose `Origin` is not
`CLIENT_ORIGIN`. This is the second half of the CSRF defence — `SameSite=Lax`
is the first — and it fails closed if a browser ever disagrees about what "same
site" means. A missing `Origin` passes: curl sends none, and a browser always
sends one on a cross-origin write, so its absence is not the attack.

**Rate limits**, per 15 minutes: register 5 per IP; login 5 per IP *and* email,
with 20 per IP on top so the per-email cap cannot be sidestepped by spraying
one guess across many accounts; refresh 30 per IP. IPv6 addresses are counted
per /56 block, because a single machine is routinely handed trillions of
individual v6 addresses.

What `req.ip` means depends on `TRUST_PROXY`. Set it wrongly and a caller can
forge `X-Forwarded-For` to walk around every limit, so it stays `false` unless
a proxy really is in front.

## Audit

`auth.register`, `auth.login`, `auth.login_failed`, `auth.logout`,
`auth.refresh_reuse`, `auth.google_login`, `auth.google_link`,
`auth.google_takeover`, `auth.device_limit`, `auth.device_removed`,
`auth.device_cooldown` and `auth.devices_reset`, each with the IP and user
agent. Never a password, a
token or a cookie: these rows are meant to be read by a person and they outlive
the request. A failed write is logged and swallowed — losing a log line is bad,
failing a sign-in that already succeeded is worse.

## Not built yet

Email verification and password reset, and the owner's admin login with
two-factor. The schema already has the rows for both (`EmailToken`,
`AdminTwoFactor`, `RecoveryCode`), and nothing here needs rewriting to add
them. The owner's device screens are not built either, though the service
functions they will call — `getDeviceStats`, `listUsersByDeviceUsage`,
`resetDevices` — are, and are tested.
