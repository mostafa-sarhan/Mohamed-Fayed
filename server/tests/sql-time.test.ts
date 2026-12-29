/**
 * Moments in hand-written SQL.
 *
 * Prisma writes a `DateTime` into a `timestamp without time zone` column as
 * UTC. A `Date` interpolated into `$queryRaw` arrives as a `timestamptz` in
 * the *process's* offset instead, and comparing the two makes every stored
 * row look as old as the machine's offset — which on a server two hours
 * ahead of UTC turned the fifteen-minute account lock into no lock at all:
 * `codeLockedUntil` is written by Prisma and compared in raw SQL, so the
 * lock read as expired the moment it was set.
 *
 * These tests are worth the most on a machine that is not set to UTC, which
 * is where the mismatch shows: in UTC the two conventions agree and the bug
 * is invisible. They are written to fail there rather than to reassure
 * everywhere.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../src/config/prisma.js";
import { sqlTime } from "../src/lib/time/sql.js";
import { resetDatabase, setUpOwner } from "./setup/helpers.js";

beforeEach(async () => {
  await resetDatabase();
});

describe("a moment going into raw SQL", () => {
  it("is the UTC wall clock, which is what the columns hold", async () => {
    const at = new Date("2026-12-28T15:50:53.582Z");
    const rows = await prisma.$queryRaw<{ shown: string }[]>`
      SELECT (${sqlTime(at)})::text AS shown
    `;
    expect(rows[0]?.shown).toBe("2026-12-28 15:50:53.582");
  });

  /**
   * The comparison the account lock is made of, on the column it is made of.
   *
   * Prisma writes `codeLockedUntil` and `claimCodeAttempt` reads it in raw
   * SQL. A lock fifteen minutes in the future has to be in the future from
   * both sides, and one fifteen minutes past has to be past.
   */
  it("agrees with Prisma about whether a lock has expired", async () => {
    const owner = await setUpOwner();

    for (const [minutes, expected] of [
      [15, true],
      [-15, false],
    ] as const) {
      await prisma.adminTwoFactor.update({
        where: { userId: owner.user.id },
        data: { codeLockedUntil: new Date(Date.now() + minutes * 60_000) },
      });

      const rows = await prisma.$queryRaw<{ locked: boolean }[]>`
        SELECT "codeLockedUntil" > ${sqlTime(new Date())} AS locked
          FROM "AdminTwoFactor"
         WHERE "userId" = ${owner.user.id}
      `;
      expect(rows[0]?.locked, `${String(minutes)} minutes from now`).toBe(expected);
    }
  });
});
