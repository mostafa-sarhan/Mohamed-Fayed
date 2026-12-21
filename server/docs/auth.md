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
| POST | `/api/auth/refresh` | refresh cookie |
| POST | `/api/auth/logout` | refresh cookie, optional |
| GET | `/api/auth/me` | `requireAuth` |

All four writes also pass the Origin check. Register, login, refresh and `/me`
answer with the same user object:

```json
{
  "id": "...", "name": "...", "email": "...",
  "avatarUrl": null, "role": "STUDENT", "emailVerified": false
}
```

Errors are the usual `{ "error": { "code", "message" } }`. The codes this
module adds: `REGISTRATION_CLOSED`, `EMAIL_TAKEN`, `INVALID_CREDENTIALS`,
`ACCOUNT_SUSPENDED`, `UNAUTHENTICATED`, `FORBIDDEN`, `ORIGIN_NOT_ALLOWED`,
`RATE_LIMITED`.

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

`auth.register`, `auth.login`, `auth.login_failed`, `auth.logout` and
`auth.refresh_reuse`, each with the IP and user agent. Never a password, a
token or a cookie: these rows are meant to be read by a person and they outlive
the request. A failed write is logged and swallowed — losing a log line is bad,
failing a sign-in that already succeeded is worse.

## Not built yet

Google sign-in, the two-device limit, email verification and password reset,
and the owner's admin login with two-factor. The schema already has the rows
for all of them (`googleSub`, `EmailToken`, `AdminTwoFactor`, `RecoveryCode`,
`Session.deviceId`), and nothing here needs rewriting to add them.
