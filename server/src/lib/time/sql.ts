/**
 * Putting a moment into a hand-written query.
 *
 * Every `DateTime` in the schema is a `timestamp without time zone`, which is
 * what Prisma asks for by default, and Prisma writes UTC into it: a row saved
 * at 15:50 UTC holds `15:50`, whatever the clock on the machine says.
 *
 * `$queryRaw` does not do that. A `Date` interpolated into one is handed to
 * the driver as a `timestamptz` carrying the *process's* offset, so on a
 * machine two hours ahead of UTC the same moment arrives as `17:50+02`. A
 * comparison then has a `timestamp` on one side and a `timestamptz` on the
 * other, and Postgres resolves it by reading the naive column as local time —
 * so the stored 15:50 becomes 13:50 UTC and every row looks two hours older
 * than it is.
 *
 * That silently unlocked the account lock. `codeLockedUntil` is written by
 * Prisma and compared in raw SQL, so on a server not set to UTC a fifteen
 * minute lock read as expired the moment it was set, and five wrong codes
 * bought a sixth, a seventh, and as many as anyone cared to send. Nothing
 * failed, nothing was logged, and the test that covers it is the only reason
 * it was ever seen — it passes in UTC, which is where this is deployed, and
 * fails anywhere else.
 *
 * So raw SQL takes its moments through here: an ISO string with the `Z`
 * dropped by the cast, which is exactly the shape Prisma stores. The naming
 * is deliberate — `sqlTime(x)` at a call site reads as a conversion, where a
 * bare `${x}` reads as nothing at all.
 */
import { Prisma } from "@prisma/client";

/**
 * A moment, for a `timestamp without time zone` column in raw SQL.
 *
 * Use it for every `Date` that goes into `$queryRaw` or `$executeRaw`. The
 * cast is what does the work: Postgres parses the ISO string, sees it has an
 * offset, converts to UTC and then drops the zone — leaving the UTC wall
 * clock, which is what is in the column.
 */
export function sqlTime(at: Date): Prisma.Sql {
  return Prisma.sql`${at.toISOString()}::timestamptz AT TIME ZONE 'UTC'`;
}
