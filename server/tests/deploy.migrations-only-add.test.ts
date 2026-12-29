/**
 * Every migration a deploy will run, read as SQL, against one rule:
 * **it may add, and it may not take away.**
 *
 * Mohamed writes on the live server — texts, prices, settings, lessons,
 * films. A migration is the only thing in a deploy that can touch any of
 * that, so this is where the promise is kept. The promise is not "we were
 * careful"; it is this file, which fails the build if a migration ever
 * drops a table or a column, truncates, or writes over rows that are
 * already there.
 *
 * It reads the files rather than running them on purpose. Running them
 * proves the ones we thought to give content to; reading them covers every
 * table in the schema, including the ones nobody remembered.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATIONS = join(import.meta.dirname, "..", "prisma", "migrations");

type Migration = { name: string; sql: string };

function migrations(): Migration[] {
  return readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(MIGRATIONS, name, "migration.sql"), "utf8") }));
}

/**
 * The SQL with its comments taken out.
 *
 * Every one of these files explains itself above the statements, and the
 * explanations are full of the words being searched for — "nothing is
 * deleted", "drops no column". Searching the raw text finds the promise and
 * reports it as the breach.
 */
function statementsOf(sql: string): string {
  return sql
    .replace(/--[^\n]*/gu, " ")
    .replace(/\/\*[\s\S]*?\*\//gu, " ")
    .replace(/\s+/gu, " ");
}

/**
 * Tables holding something a person typed, as opposed to bookkeeping.
 *
 * This is the list the rule protects. It is written out rather than read
 * from the schema so that a new table has to be considered: a model added
 * without a thought here is bookkeeping by default, and a migration that
 * deletes from it is caught by the blunter rules below anyway.
 */
const CONTENT_TABLES = [
  "HomeContent", "FaqItem", "ShowcaseItem", "ClientLogo", "Audience", "Outcome",
  "Course", "Module", "Lesson", "Asset", "LessonAttachment",
  "User", "Enrollment", "Payment", "Order", "Settings", "Pricing",
];

describe("the migrations a deploy will run", () => {
  it("has migrations to read", () => {
    expect(migrations().length).toBeGreaterThan(20);
  });

  /** The three that cannot be undone, in any migration, ever. */
  it("never drops a table, drops a column, or truncates", () => {
    const broken: string[] = [];

    for (const { name, sql } of migrations()) {
      const body = statementsOf(sql);
      if (/\bdrop\s+table\b/iu.test(body)) broken.push(`${name}: drops a table`);
      if (/\bdrop\s+column\b/iu.test(body)) broken.push(`${name}: drops a column`);
      if (/\btruncate\b/iu.test(body)) broken.push(`${name}: truncates`);
    }

    expect(broken).toEqual([]);
  });

  /**
   * A column may be widened, never narrowed.
   *
   * `drop not null` lets through a value that was refused before and loses
   * nothing. `set not null` and `type` both reject rows that already exist —
   * the first every row with a blank in it, the second every row the new
   * type cannot hold — and a deploy is the worst possible moment to find
   * out which of Mohamed's rows those are.
   */
  it("never narrows a column that already holds something", () => {
    const broken: string[] = [];

    for (const { name, sql } of migrations()) {
      const body = statementsOf(sql);
      // A column created in the same migration is not "already holding"
      // anything, so `add column ... not null` is fine and is not this.
      for (const match of body.matchAll(/alter\s+column\s+"?(\w+)"?\s+(set\s+not\s+null|type)\b/giu)) {
        broken.push(`${name}: narrows ${match[1] ?? "?"} (${(match[2] ?? "").toLowerCase()})`);
      }
    }

    expect(broken).toEqual([]);
  });

  /**
   * Writing over rows that are already there.
   *
   * Three migrations do write data, and each is listed here with the reason
   * it is allowed. The list is the point: a new migration that writes to a
   * content table fails this test until somebody adds it on purpose and says
   * why — which is the conversation that should happen before it ships, not
   * after a deploy has overwritten the home page.
   */
  const ALLOWED_TO_WRITE: Record<string, string> = {
    "20261223110914_enrollment_granted_at_session_last_seen_index":
      "fills a column added three lines above it, from the row's own createdAt",
    "20261224060000_approved_home_copy":
      "only where every value is still the seed's own and untouched",
    "20261228171829_device_removals":
      "inserts into the table it creates",
  };

  it("writes over nothing that Mohamed may have typed", () => {
    const unexpected: string[] = [];

    for (const { name, sql } of migrations()) {
      const body = statementsOf(sql);
      const writes = CONTENT_TABLES.some((table) =>
        new RegExp(`\\b(update|delete\\s+from|insert\\s+into)\\s+"?${table}"?\\b`, "iu").test(body),
      );
      if (writes && !(name in ALLOWED_TO_WRITE)) {
        unexpected.push(`${name}: writes to a content table with no reason given`);
      }
    }

    expect(unexpected).toEqual([]);
  });

  /** And every reason on the list still belongs to a migration that exists. */
  it("leaves no stale reason behind", () => {
    const names = new Set(migrations().map((m) => m.name));
    expect(Object.keys(ALLOWED_TO_WRITE).filter((name) => !names.has(name))).toEqual([]);
  });

  /**
   * The one that rewrites the home page, read closely.
   *
   * It exists for a database still holding the first seed's placeholder
   * words, and it is the only migration that can replace something a visitor
   * reads. Its whole safety is in two guards, so both are pinned: the
   * headline has to be the seed's own with no Arabic beside it, and the
   * questions have to be exactly the three placeholders. One edit by
   * Mohamed to either and the migration does nothing at all.
   */
  it("guards the home-page rewrite on the text being untouched", () => {
    const sql = readFileSync(join(MIGRATIONS, "20261224060000_approved_home_copy", "migration.sql"), "utf8");
    const body = statementsOf(sql);

    expect(body).toMatch(/where\s+"id"\s*=\s*'home'\s+and\s+"heroTitle"\s*=\s*'[^']+'\s+and\s+"heroTitleAr"\s+is\s+null/iu);

    // The questions are replaced only inside an `if` that counts them first.
    const deleteAt = body.toLowerCase().indexOf('delete from "faqitem"');
    expect(deleteAt).toBeGreaterThan(-1);
    const before = body.slice(0, deleteAt).toLowerCase();
    expect(before).toContain('if (select count(*) from "faqitem") = 3');
    expect(before).toContain('and "answerar" is null) = 3');
    expect(before.lastIndexOf("then")).toBeGreaterThan(before.lastIndexOf("end if"));
  });
});
