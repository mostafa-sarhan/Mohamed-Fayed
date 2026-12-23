/**
 * Dates as the owner's own browser would write them.
 *
 * `undefined` as the locale, deliberately: it means "whatever this browser is
 * set to" rather than a locale picked here, so the one person reading these
 * sees them the way everything else on their machine writes them. The server
 * sends ISO strings in UTC and the browser does the conversion, so a device
 * last seen at 22:40 in Cairo says 22:40 in Cairo.
 */

/**
 * Day before month, with the month named: "21 Dec 2026".
 *
 * Assembled from the parts rather than taken whole from `toLocaleDateString`,
 * because the two halves of this answer come from different places. The order
 * is the design's and does not change; the month's *name* is the browser's,
 * so a machine set to French says "21 déc. 2026" rather than an English month
 * in a French page. Taking the whole string would hand the order over too,
 * and an American browser would say "Dec 21, 2026".
 */
function parts(when: Date, withYear: boolean): string {
  const formatter = new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  });

  const found = new Map(formatter.formatToParts(when).map((part) => [part.type, part.value]));
  const day = found.get("day") ?? "";
  const month = found.get("month") ?? "";
  const year = found.get("year");

  return [day, month, ...(year === undefined ? [] : [year])].join(" ");
}

/** "21 Dec 2026". */
export function formatDay(iso: string | null): string | null {
  if (!iso) return null;

  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;

  return parts(when, true);
}

/** "21 Dec", for the inside of a longer line where the year is noise. */
export function formatShortDay(iso: string): string | null {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return null;

  return parts(when, false);
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * "active now", "active 2 hours ago", "active 3 days ago".
 *
 * Rounded down and written out rather than exact, because the question it
 * answers is "is this one of mine, and is it still in use" — and "active 2
 * hours ago" answers that better than a timestamp does.
 */
export function formatLastSeen(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "active recently";

  const ago = Date.now() - when.getTime();

  if (ago < 2 * MINUTE) return "active now";
  if (ago < HOUR) {
    const minutes = Math.floor(ago / MINUTE);
    return `active ${String(minutes)} ${minutes === 1 ? "minute" : "minutes"} ago`;
  }
  if (ago < DAY) {
    const hours = Math.floor(ago / HOUR);
    return `active ${String(hours)} ${hours === 1 ? "hour" : "hours"} ago`;
  }

  const days = Math.floor(ago / DAY);
  if (days < 30) return `active ${String(days)} ${days === 1 ? "day" : "days"} ago`;

  return `last active ${formatShortDay(iso) ?? "a while ago"}`;
}

/**
 * "Today, 18:42", "19 Dec, 21:15".
 *
 * For the activity table, where "16 days ago" is the wrong answer: what the
 * owner is reading that table for is the shape of the attempts — four in one
 * evening, or four over a month — and that only shows in clock times.
 */
export function formatMoment(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return "";

  const clock = new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(when);

  const now = new Date();
  const sameDay =
    when.getFullYear() === now.getFullYear() &&
    when.getMonth() === now.getMonth() &&
    when.getDate() === now.getDate();

  return `${sameDay ? "Today" : (parts(when, false) ?? "")}, ${clock}`;
}
