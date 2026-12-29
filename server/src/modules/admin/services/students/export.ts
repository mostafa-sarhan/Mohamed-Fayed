/**
 * The students list as a CSV, however many rows that is.
 */
import { Prisma } from "@prisma/client";
import { prisma } from "../../../../config/prisma.js";
import { writeAuditLog } from "../../../../lib/audit.js";
import { type StudentExportQuery } from "../../schemas/students.schema.js";
import {
  accessOf,
  ACTIVITY_DAYS,
  DEVICE_WINDOW,
  since,
  STUDENTS,
  type StudentActionContext,
} from "./rules.js";
import { allFlaggedIds, filterWhere, lastActive, lastSeenFor, searchWhere } from "./filters.js";
import { displayName } from "../../../../lib/display-name.js";
import { sqlTime } from "../../../../lib/time/sql.js";

/** Rows per batch while writing a CSV, so a big export is never all in memory. */
const EXPORT_BATCH = 500;

/** The most rows one CSV holds. Past this the answer is a real report, not a file. */
const EXPORT_LIMIT = 50_000;

/* -- the export ------------------------------------------------------------ */

/**
 * One CSV cell.
 *
 * Two separate jobs, and they are often confused:
 *
 * **Quoting** is RFC 4180 — a field holding a comma, a quote or a newline is
 * wrapped in quotes and its own quotes are doubled. Without it, a student
 * called "Ali, Mohamed" silently becomes two columns.
 *
 * **Neutralising** is about the spreadsheet, not the format. Excel and Sheets
 * treat a cell beginning `=`, `+`, `-`, `@` or a tab as a formula, so a name
 * of `=HYPERLINK("http://…")` runs when the owner opens their own export.
 * The fix below is a leading apostrophe, which is the documented escape: it
 * survives the quoting, a reopened file and a paste into another sheet. A
 * leading space does not — a spreadsheet that trims before it parses sees the
 * formula again — so the apostrophe is what this does.
 */
function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";

  const text = String(value);

  /*
   * A cell that opens with =, +, -, @ or a tab is a formula to Excel and to
   * Sheets, so a student named `=HYPERLINK("http://evil.test")` would run
   * when the owner opened their own export.
   *
   * An apostrophe rather than a leading space. A space works until it does
   * not: Excel drops leading spaces when the file is pasted, when "Text to
   * Columns" is used, and in several of its CSV import paths — and the
   * formula comes back. The apostrophe is the documented escape and it
   * survives all of those.
   *
   * It is not free: Excel hides a leading apostrophe it added itself, but a
   * file it is merely opening shows the character in the cell. The cell reads
   * `'=1+1` rather than `=1+1`. That is the trade — a visible apostrophe on
   * the handful of cells that start with one of these characters, against a
   * formula running when the owner opens their own export.
   *
   * The leading spaces are looked past for the same reason: "   =cmd" is a
   * formula to anything that trims first.
   */
  const dangerous = /^[ \t]*[=+\-@\t\r]/.test(text);
  const prepared = dangerous ? `'${text}` : text;

  return /[",\n\r]/.test(prepared) ? `"${prepared.replaceAll('"', '""')}"` : prepared;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  // CRLF, which is what RFC 4180 says and what Excel on Windows expects.
  return `${cells.map(csvCell).join(",")}\r\n`;
}

const EXPORT_HEADER = [
  "Name",
  "Email",
  "Access",
  "Amount paid (EGP)",
  "Method",
  "Joined",
  "Last active",
  `Devices (${ACTIVITY_DAYS} days)`,
];

/** An ISO day, which sorts correctly in a spreadsheet and is unambiguous. */
function csvDate(value: Date | null): string {
  return value ? value.toISOString().slice(0, 10) : "";
}

/** Piastres as pounds, exactly: integer arithmetic, never a division. */
function egp(amountCents: number | null): string {
  if (amountCents === null) return "";
  const sign = amountCents < 0 ? "-" : "";
  const absolute = Math.abs(amountCents);
  return `${sign}${Math.trunc(absolute / 100)}.${String(absolute % 100).padStart(2, "0")}`;
}

/**
 * The current view as a CSV, a batch at a time.
 *
 * An async generator rather than a string: the caller writes each chunk to
 * the response as it arrives, so the memory this costs is one batch and not
 * one export. Five thousand students is nothing; the point is that fifty
 * thousand is also nothing.
 */
export async function* exportStudents(query: StudentExportQuery): AsyncGenerator<string> {
  const flaggedIds = await allFlaggedIds();
  const flagged = new Set(flaggedIds);

  const where: Prisma.UserWhereInput = {
    ...STUDENTS,
    ...searchWhere(query.q),
    ...filterWhere(query.filter, flaggedIds),
  };

  // The byte-order mark. Excel opens a UTF-8 file without one as the local
  // code page, which turns every Arabic name into mojibake — the single most
  // common complaint about exports, and three bytes to prevent.
  yield "\uFEFF";
  yield csvRow(EXPORT_HEADER);

  let cursor: string | undefined;
  let written = 0;

  while (written < EXPORT_LIMIT) {
    const batch = await prisma.user.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: EXPORT_BATCH,
      // Keyset paging, not `skip`: `skip` makes the database count past every
      // row it has already sent, so the last batch of a long export costs the
      // most. A cursor costs the same every time.
      ...(cursor === undefined ? {} : { cursor: { id: cursor }, skip: 1 }),
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        createdAt: true,
        lastLoginAt: true,
        // Revoked ones too: what a student paid is still true after their
        // access was taken away, and a column of blanks beside refunded
        // students is the file quietly losing the money.
        enrollments: {
          orderBy: { grantedAt: "desc" },
          select: {
            grantedAt: true,
            revokedAt: true,
            source: true,
            payment: { select: { amountCents: true } },
          },
          take: 1,
        },
      },
    });

    if (batch.length === 0) break;

    const ids = batch.map((row) => row.id);
    const [devices, lastSeen] = await Promise.all([distinctDevicesFor(ids), lastSeenFor(ids)]);

    for (const row of batch) {
      const enrolment = row.enrollments[0];
      const access = accessOf({
        status: row.status,
        enrolledAt: enrolment?.revokedAt === null ? enrolment.grantedAt : null,
      });

      yield csvRow([
        displayName(row),
        row.email,
        flagged.has(row.id) ? `${access} (flagged)` : access,
        egp(enrolment?.payment?.amountCents ?? null),
        enrolment?.source ?? "",
        csvDate(row.createdAt),
        csvDate(lastActive(lastSeen.get(row.id), row.lastLoginAt)),
        devices.get(row.id) ?? 0,
      ]);
    }

    written += batch.length;
    cursor = batch[batch.length - 1]?.id;
    if (batch.length < EXPORT_BATCH) break;
  }
}

/** Distinct devices in the window, for a batch of students, in one query. */
async function distinctDevicesFor(ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();

  const from = since(ACTIVITY_DAYS);
  const rows = await prisma.$queryRaw<{ userId: string; devices: number }[]>`
    SELECT seen."userId", COUNT(DISTINCT seen."deviceId")::int AS "devices"
    FROM (
      SELECT "userId", "deviceId" FROM "Session"
      WHERE ${DEVICE_WINDOW.sessionColumn} >= ${sqlTime(from)} AND "userId" IN (${Prisma.join(ids)})
      UNION ALL
      SELECT "userId", "deviceId" FROM "DeviceAttempt"
      WHERE ${DEVICE_WINDOW.attemptColumn} >= ${sqlTime(from)} AND "userId" IN (${Prisma.join(ids)})
    ) AS seen
    GROUP BY seen."userId"
  `;

  return new Map(rows.map((row) => [row.userId, row.devices]));
}

/** The name the browser saves it under. */
export function exportFilename(query: StudentExportQuery): string {
  const day = new Date().toISOString().slice(0, 10);
  return `students-${query.filter}-${day}.csv`;
}

export async function recordExport(
  query: StudentExportQuery,
  context: StudentActionContext,
): Promise<void> {
  await writeAuditLog({
    action: "student.export",
    actorId: context.actorId,
    targetType: "User",
    meta: {
      filter: query.filter,
      // The search term is the owner's own words about their own students,
      // and knowing what was looked for is half of knowing what was taken.
      ...(query.q === undefined ? {} : { search: query.q }),
    },
    origin: context.origin,
  });
}
