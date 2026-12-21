# Database

Postgres, through Prisma. `prisma/schema.prisma` is the source of truth; the SQL
in `prisma/migrations/` is generated from it and is never edited by hand.

## Rules that apply everywhere

- **Ids** are cuid strings (`@default(cuid())`).
- **Timestamps.** Every table has `createdAt`. Every table has `updatedAt`
  except `AuditLog`, which is written once and never edited.
- **Money** is an `Int` of piastres (100 piastres = 1 EGP) in a `*Cents` field,
  next to a `currency` string that defaults to `"EGP"`. Never a `Float`:
  binary floating point cannot hold `0.1` exactly, and prices must round-trip.
- **Emails** are unique and stored lowercase. The app lowercases before writing;
  `OWNER_EMAIL` is lowercased by the env validation for the same reason.
- **Ordering** is an `Int position`, indexed but deliberately **not** unique, so
  a drag-and-drop reorder can rewrite every row in a list inside one
  transaction without a constraint firing halfway through.
- **Users are never deleted**, only suspended. Anything recording what a person
  did or paid — `Payment`, `Enrollment`, `AuditLog`, `Asset.uploadedBy` — is
  `onDelete: Restrict`, so the database refuses a delete that would strand
  history. Course content cascades instead: delete a module and its lessons and
  their attachments go with it.
- **Singletons** (`SiteSettings`, `HomeContent`) have a fixed id — `"site"` and
  `"home"`. The app always reads and writes that id, which is what keeps them
  single; there is no second row to get out of step.
- **Secrets are stored hashed**, never in the clear: refresh tokens, email
  tokens and recovery codes all keep a `*Hash`. `AdminTwoFactor.secretEncrypted`
  is the one exception, because TOTP needs the secret back to check a code — it
  is encrypted rather than hashed, and the encryption itself arrives with the
  auth stage.

## Relationship overview

```
User ─┬─< Session, EmailToken, RecoveryCode, AdminTwoFactor   (cascade)
      ├─< LessonProgress                                      (cascade)
      ├─< Payment, Enrollment, AuditLog, Asset                (restrict)
      └─< Payment.recordedBy, Enrollment.grantedBy            (restrict, admin actor)

Course ──< Module ──< Lesson ──< LessonAttachment             (cascade down the chain)
                        │              │
                        └── videoAsset └── asset ──> Asset    (set null / restrict)

Course ──< Payment ──1:1── Enrollment >── User
                              (unique per user+course)

Asset <── ShowcaseItem, HomeContent.heroMedia, HomeContent.mentorPhoto
```

## Models

### Users and access

**User** — everyone with a login: the students and the single owner. `role` is
`STUDENT` or `OWNER`; `status` is `ACTIVE` or `SUSPENDED`. `passwordHash` and
`googleSub` are both optional, so an account can be password-only, Google-only
or both. `lastDeviceRemovalAt` exists to rate-limit device swapping later.
Indexed for the admin student list: by `name`, by `(role, status)`, by
`createdAt`. Email needs no index of its own — unique already is one.

**AdminTwoFactor** — the owner's TOTP secret, one row per user (`userId` is
unique). `enabledAt` stays null while enrolment has been started but not
confirmed.

**RecoveryCode** — single-use backup codes for two-factor login. Only
`codeHash` is stored, so a leaked database cannot be used to sign in. `usedAt`
marks one spent.

**Session** — one signed-in device. `refreshTokenHash` is unique; `deviceId` is
a stable identifier the client keeps so a re-login reuses the row, and
`deviceLabel` is what the user reads in their device list. Revoking rather than
deleting is how "sign out this device" and the device limit work, and
`(userId, revokedAt)` is indexed because "the devices signed in right now" is
the query the app asks most. `previousRefreshTokenHash` keeps the hash retired
by the last rotation and `rotatedAt` records when: presenting that hash within
30 seconds is two tabs refreshing at once, and later than that is a replay,
which revokes the session. See [auth.md](auth.md).

**EmailToken** — a one-time link, either `VERIFY_EMAIL` or `RESET_PASSWORD`.
Hash only, with `expiresAt` and `usedAt`.

### Course content

**Course** — `slug` is the public identifier. `priceCents` of 0 means the price
has not been set, not that the course is free. `isPublished` and
`isEnrollmentOpen` are separate so the owner can close enrolment without taking
the course page down.

**Module** — a section of a course, ordered by `position` within its course.

**Lesson** — a single video, ordered by `position` within its module.
`isPreview` lets one be watched without an enrollment, for the public page.
`videoAssetId` is unique (a video belongs to one lesson) and is `SetNull` on
delete: detaching the file must not take the lesson with it, which is why it is
not part of the cascading content chain.

**Asset** — an uploaded file: a lesson video, a downloadable file, or an image
used in the site content. `storageKey` is the path in object storage and is the
identity of the bytes, so it is unique. `sizeBytes` is a `BigInt` because a long
4K video passes the 2 GB ceiling of an `Int`. `status` walks
`UPLOADING → PROCESSING → READY`, or `FAILED`.

**LessonAttachment** — a file offered alongside a lesson, ordered by `position`.
The lesson side cascades; the asset side is `Restrict`, so bytes still in use
cannot be deleted by accident.

**LessonProgress** — how far a student has watched a lesson: `lastPositionSec`
for resuming, `completedAt` once finished. Unique on `(userId, lessonId)`.
Derived data, so both sides cascade.

### Money

**Payment** — an attempt to pay for a course, by card (`XPAY`), by bank transfer
(`INSTAPAY`) or recorded by hand (`MANUAL`). Rows are kept whatever the outcome,
because a payment is the audit trail behind someone's access. `providerRef` is
unique, so a webhook delivered twice cannot create a second payment.
`rawPayload` keeps the provider's message untouched for disputes.
`recordedById` is the admin who entered a manual or InstaPay payment.
`(status, createdAt)` is indexed for the payments screen.

**Enrollment** — access to a course. Unique on `(userId, courseId)`: one
enrollment per student per course. `paymentId` is unique and optional — null
when an admin granted access by hand, in which case `grantedById` says who.
Access is removed by setting `revokedAt`, never by deleting the row, so the
history of who could watch what and when survives.

### Site content

Everything the owner edits from the dashboard.

**SiteSettings** — singleton, id `"site"`. Brand name, WhatsApp number, support
email, the InstaPay handle and the instructions shown after a transfer, and
`isRegistrationOpen` to close sign-ups without taking the site down.

**SocialLink** — one row per social account in the footer, ordered by
`position`, hidden individually with `isVisible`.

**HomeContent** — singleton, id `"home"`. The hero copy and CTA label, the
mentor block, the footer description, and optional references to a hero media
asset and a mentor photo. Those two asset fields are unique because the row is a
singleton, which makes each a one-to-one relation.

**ShowcaseItem** — a piece of work in the showcase strip: an asset, a title, an
optional caption, ordered by `position`.

**FaqItem** — a question and answer in the FAQ accordion, ordered by `position`.

### Devices

**DeviceAttempt** — one row every time the two-device limit got in someone's
way: who, which device (the `did` cookie and its label), the IP and user agent,
and the outcome (`REFUSED`, `RESOLVED`, `COOLDOWN`). A pure log row, so it has
`createdAt` and no `updatedAt`.

It exists because the session table cannot answer "is this one person on a new
laptop, or is this password being shared?" — the sessions that were refused
were never created, so they leave no trace there. Indexed on
`(userId, createdAt)` for one account's history and on `(createdAt)` for the
sweep across everybody. Cascades with the user, like `Session`.

`User.lastDeviceRemovalAt` is the other half: the seven-day cooldown on
swapping devices is measured from it, and `resetDevices` clears it.

### Audit

**AuditLog** — append-only record of anything an admin did that affects money or
access. `action` is a dotted verb such as `enrollment.grant`; `targetType` and
`targetId` point at the record. `actorId` is null for something the system did
on its own. No `updatedAt`: a log line is written once. Indexed by
`(targetType, targetId)` for "everything that happened to this record" and by
`createdAt` for the newest-first feed.

## Working with it

```bash
docker compose up -d        # from the repo root: Postgres on localhost:5433

cd server
npm run prisma:migrate      # create and apply a migration after a schema change
npm run prisma:generate     # regenerate the client
npm run db:seed             # idempotent; safe to run against a live database
npm run db:studio           # browse the data at http://localhost:5555
```

`prisma.config.ts` holds the CLI configuration, including where the seed is. It
replaces the `prisma` key in package.json, which is deprecated in Prisma 6 and
removed in 7. One consequence: a config file turns off Prisma's automatic `.env`
loading, so that file imports `dotenv/config` itself.

### The seed

`src/db/seed.ts`. It lives under `src/` rather than in `prisma/` so that
`npm run typecheck` and `npm run build` cover it like any other source file.

It is idempotent by construction: every step creates a row only when it is
missing, and never updates one that exists. A second run writes nothing at all,
not even an `updatedAt` bump, and it will not undo the owner's edits — so it is
safe against a live database.

It creates the two singletons, three placeholder FAQ items (only into an empty
table, since their wording is meant to be rewritten), one social link per
platform for Instagram, TikTok, YouTube and WhatsApp with `#` urls, the
`ai-commercials` course, and the owner account from `OWNER_EMAIL`.

The owner is the one step that will repair an existing row: if that account
exists but is not `OWNER`/`ACTIVE`, it is put back. If a *different* account
already holds the `OWNER` role, the seed stops with an error rather than
creating a second owner. The owner has no password — a way to set one arrives
with the auth stage.
