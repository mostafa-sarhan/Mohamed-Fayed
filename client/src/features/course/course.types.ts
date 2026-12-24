/**
 * What the public course route sends, as the server sends it.
 *
 * Written out here rather than imported from the server: the two are separate
 * builds, and a shared type would be a shared build. `tests/course-contract.test.ts`
 * is what keeps the two honest, the same arrangement `features/learn` uses.
 *
 * Note what is absent, because it is absent on the server too and these types
 * are how a reader finds that out: no storage key, no file name, no
 * attachment, no progress, and no lesson a visitor is not allowed to be told
 * about. The one thing added over the student's outline is `isFree`.
 */

export type PublicLesson = {
  id: string;
  title: string;
  durationSec: number | null;
  /** Watchable without paying. The server decides; the page only draws it. */
  isFree: boolean;
};

export type PublicModule = {
  id: string;
  title: string;
  /** The sentence under the name, as the owner wrote it, or null. */
  description: string | null;
  lessons: PublicLesson[];
};

export type PublicOutline = {
  course: { id: string; title: string; subtitle: string | null };
  modules: PublicModule[];
  lessonsTotal: number;
  freeLessonsTotal: number;
  /** Null when not one visible lesson has a known length. */
  secondsTotal: number | null;
};

/**
 * What a coupon is worth, as the server worked it out.
 *
 * Every figure here came from the server and none of them was ever sent to
 * it. The page has no arithmetic of its own about money: it prints what it
 * was told, which is the only way the number on the page and the number at
 * the till cannot disagree.
 */
export type Quote = {
  listPriceCents: number;
  discountCents: number;
  payCents: number;
  couponApplied: boolean;
  couponCode: string | null;
  pounds: number;
};
