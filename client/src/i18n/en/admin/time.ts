/**
 * Days, clock times and "2 hours ago", for the dashboard.
 *
 * English is the source of truth; ../../ar/admin/time.ts is its mirror.
 *
 * The relative phrases are bare — "now", "2 hours ago", "21 Dec" — and the
 * two framings that wrap them are separate keys. The device lists say
 * "active 2 hours ago" with no column heading to lean on; the students table
 * has "Last active" over the column and wants the phrase alone. Arabic
 * frames it once, in front, which is why this is two functions and not a
 * prefix the pages paste on.
 */
import { counterFor } from "../../plural";

const count = counterFor("en");

export const time = {
  /** The clock part of a moment in the activity table. */
  today: "Today",

  /** Relative, bare. */
  now: "now",
  recently: "recently",
  minutesAgo: (n: number) => count(n, { one: "{n} minute ago", other: "{n} minutes ago" }),
  hoursAgo: (n: number) => count(n, { one: "{n} hour ago", other: "{n} hours ago" }),
  daysAgo: (n: number) => count(n, { one: "{n} day ago", other: "{n} days ago" }),

  /** Framed: a device list, and a sentence on the student's own page. */
  active: (phrase: string) => `active ${phrase}`,
  lastActive: (phrase: string) => `last active ${phrase}`,

  never: "never",
  neverSignedIn: "never signed in",
};
