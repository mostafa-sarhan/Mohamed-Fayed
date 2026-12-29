import type { AdminTimeDict } from "../../types";
import { counterFor } from "../../plural";

/** See ../../en/admin/time.ts — English is the source of truth. */
const count = counterFor("ar");

export const time = {
  today: "النهارده",

  now: "دلوقتي",
  recently: "من شوية",
  minutesAgo: (n: number) =>
    count(n, {
      zero: "دلوقتي",
      one: "من دقيقة",
      two: "من دقيقتين",
      few: "من {n} دقايق",
      many: "من {n} دقيقة",
      other: "من {n} دقيقة",
    }),
  hoursAgo: (n: number) =>
    count(n, {
      zero: "دلوقتي",
      one: "من ساعة",
      two: "من ساعتين",
      few: "من {n} ساعات",
      many: "من {n} ساعة",
      other: "من {n} ساعة",
    }),
  daysAgo: (n: number) =>
    count(n, {
      zero: "النهارده",
      one: "من يوم",
      two: "من يومين",
      few: "من {n} أيام",
      many: "من {n} يوم",
      other: "من {n} يوم",
    }),

  /*
   * Arabic frames the phrase once, in front, so the sentence form adds
   * nothing: "آخر نشاط من ساعتين" is already how you would say it inside a
   * sentence, and "آخر آخر نشاط" is not.
   */
  active: (phrase: string) => `آخر نشاط ${phrase}`,
  lastActive: (phrase: string) => `آخر نشاط ${phrase}`,

  never: "ولا مرة",
  neverSignedIn: "ماسجّلش دخول ولا مرة",
} satisfies AdminTimeDict;
