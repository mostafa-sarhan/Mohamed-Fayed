# Testing

Vitest and Supertest, driving the real Express app against a real Postgres
database. No mocks: the things worth testing here are cookies, sessions and
what the database actually enforces, and a mock of Prisma would only test the
mock.

## One-time setup

The suite needs its own database, because it truncates every table between
tests.

```bash
docker compose up -d                                        # from the repo root
docker compose exec db createdb -U course course_platform_test
```

Then make sure `server/.env` has `DATABASE_URL_TEST`, as `.env.example` shows:

```
DATABASE_URL_TEST=postgresql://course:course@localhost:5433/course_platform_test?schema=public
```

## Running

```bash
cd server
npm test           # once
npm run test:watch # re-run on change
```

`tests/setup/global-setup.ts` runs `prisma migrate deploy` against the test
database before anything else, so a new migration is picked up automatically.

## How it is wired

- **`tests/setup/test-env.ts`** runs before every test file and points
  `DATABASE_URL` at `DATABASE_URL_TEST`. It refuses to run if the two are the
  same, which is the guard that stops a stray run from emptying your
  development data.
- **`test-env.ts` also points `STORAGE_DIR` at a throwaway directory** under
  the OS temporary folder, named for the process. The lesson-file tests write
  real bytes and delete them again, so a run pointed at a developer's own
  `STORAGE_DIR` would be a run that quietly removes files belonging to real
  lessons.
- **`resetDatabase()`** truncates every table except `_prisma_migrations`, in
  `beforeEach`. Each test starts from nothing and builds only what it needs.
  The file tests clear the storage directory alongside it: otherwise "nothing
  was written" is measured against whatever the last test left behind.
- **`resetRateLimits()`** empties the rate-limit buckets in `beforeEach`. Every
  request in the suite comes from the same loopback address, so without this
  the sixth sign-in of the run would get a 429 instead of the test's answer.
- **`fileParallelism: false`** in `vitest.config.ts`. One database, truncated
  between tests: two files at once would pull rows out from under each other.
- Tests are typechecked and linted like the rest of the code, through
  `tsconfig.test.json`.

## The tests that need ffmpeg

`tests/admin.video-processing.test.ts` runs ffmpeg, and builds its own
fixtures with it: two-second clips of colour bars, one silent, one portrait.
**No video file is committed**, and nothing depends on a sample somebody has
to remember to keep.

`tests/admin.video-resilience.test.ts` is what the pipeline does when
something underneath it goes wrong — a heartbeat that cannot be written, a
restart during an encode, a job that keeps crashing the server, a published
folder whose rows failed, an upload that arrived in full and was never
finished. Only the two cases that need a real encode are behind
`describe.runIf`; the rest run without ffmpeg, deliberately, because a failure
nobody can reproduce without a video encoder installed is a failure that will
not be noticed.

Without ffmpeg those files skip — and report a passing test whose name says
which binary is missing and how to install it. A `console.warn` at module
scope is swallowed by the runner, so a file reported as skipped with no
reason is a green tick that means nothing; the reader has to already know why
to notice. The reason goes in the results instead.

```bash
brew install ffmpeg       # macOS
```

Those are the tests that prove a segment on disk really is encrypted, so a
run without them has not checked the one thing most worth checking.

## Conventions

`tests/setup/helpers.ts` holds the shared pieces: `createUser()` to put a user
straight in the database, `cookieValue()` / `cookieAttributes()` to read a
`Set-Cookie` header, `cookieHeader()` to send specific cookies, and `errorOf()`
/ `userOf()` to read a response body with a type instead of `any`.

Reach for `createUser()` when the test is about something else and a user is
just setup. Go through `POST /api/auth/register` when the registering itself is
what is under test.
